import pool from '#services/pg_pool.js';
import { transaction, minorUnits, CheckoutError } from '#utils/checkout.js';
import { requestFreshRatesForQuote } from '#services/shipping-rates.service.js';
import { ShipbubbleError } from '#services/shipbubble.service.js';

const BOOKABLE_ORDER_STATUSES = [
    'processing', 'awaiting_shipment', 'packed', 'shipped', 'out_for_delivery',
];

function quoteDataWith(quote, updates) {
    return { ...(quote.quote_data ?? {}), ...updates };
}

async function lockedQuote(client, quoteId) {
    const { rows } = await client.query(
        `SELECT q.*, o.payment_status AS order_payment_status,
                o.status AS order_status
         FROM shipbubble_rate_quotes q
         JOIN orders o ON o.id = q.order_id
         WHERE q.id = $1
         FOR UPDATE OF q, o`,
        [quoteId]
    );
    const quote = rows[0];
    if (!quote) throw new CheckoutError('ShipBubble quote not found', 404);
    if (quote.order_payment_status !== 'paid' ||
        !BOOKABLE_ORDER_STATUSES.includes(quote.order_status))
        throw new CheckoutError('Order is no longer eligible for shipping', 409);
    const { rows: shipments } = await client.query(
        `SELECT id FROM shipments
         WHERE order_id = $1 AND vendor_id = $2
           AND shipping_group_key IS NOT DISTINCT FROM $3
         LIMIT 1`,
        [quote.order_id, quote.vendor_id, quote.package_group_key]
    );
    if (shipments.length)
        throw new CheckoutError('A shipment already exists for this package', 409);
    return quote;
}

async function enqueueUpdatedQuote(quoteId, { requestToken, amount, currency, quoteData }) {
    await pool.query(
        `UPDATE shipbubble_rate_quotes
         SET request_token = $2, amount = $3, currency = $4,
             quote_data = $5::jsonb, booking_status = 'pending',
             processing_until = NULL, booking_error = NULL
         WHERE id = $1 AND booking_status IN ('processing', 'needs_review')`,
        [quoteId, requestToken, amount, currency, JSON.stringify(quoteData)]
    );
}

class ShipbubbleLabel {
    static async getBookingIssues({ offset = 0, limit = 20 } = {}) {
        const where = `q.booking_status IN ('failed', 'needs_review')
            AND q.order_id IS NOT NULL
            AND o.payment_status = 'paid'`;
        const [countResult, result] = await Promise.all([
            pool.query(
                `SELECT COUNT(*)::int AS total
                 FROM shipbubble_rate_quotes q
                 JOIN orders o ON o.id = q.order_id
                 WHERE ${where}`
            ),
            pool.query(
                `SELECT q.id AS quote_id, q.order_id, o.order_number,
                        o.status AS order_status, o.payment_status,
                        q.vendor_id, q.package_group_key,
                        q.quote_data->>'category_id' AS shipbubble_category_id,
                        vs.store_name AS vendor_name,
                        q.courier_name, q.service_code, q.amount, q.currency,
                        q.booking_status, q.booking_attempts, q.booking_error,
                        jsonb_build_object(
                            'refreshed_at', q.quote_data#>>'{rebooking,refreshed_at}',
                            'selected_option', q.quote_data#>'{rebooking,selected_option}',
                            'options', q.quote_data#>'{rebooking,options}'
                        ) AS refreshed_rate,
                        q.quote_data->>'retry_requested_by_user_id' AS retry_requested_by_user_id,
                        q.quote_data->>'retry_requested_at' AS retry_requested_at,
                        q.created_at AS quote_created_at, q.booked_at,
                        s.id AS shipment_id, s.shipbubble_order_id,
                        s.tracking_number, s.tracking_url, s.waybill_document
                 FROM shipbubble_rate_quotes q
                 JOIN orders o ON o.id = q.order_id
                 LEFT JOIN vendor_settings vs ON vs.vendor_id = q.vendor_id
                 LEFT JOIN shipments s
                   ON s.order_id = q.order_id AND s.vendor_id = q.vendor_id
                   AND s.shipping_group_key IS NOT DISTINCT FROM q.package_group_key
                 WHERE ${where}
                 ORDER BY q.created_at ASC, q.id ASC
                 LIMIT $1 OFFSET $2`,
                [limit, offset]
            ),
        ]);
        return { rows: result.rows, total: countResult.rows[0]?.total ?? 0 };
    }

    static async retryBooking(quoteId, acceptRateChange = false, selection = {}, actorUserId = null) {
        if (acceptRateChange) {
            return transaction(pool, async (client) => {
                const quote = await lockedQuote(client, quoteId);
                if (quote.booking_status === 'pending' || quote.booking_status === 'processing')
                    return { status: 'already_queued', quote_id: quote.id };
                if (quote.booking_status === 'completed')
                    return { status: 'already_booked', quote_id: quote.id };
                const refreshed = quote.quote_data?.rebooking;
                if (quote.booking_status !== 'needs_review' || !refreshed?.request_token)
                    throw new CheckoutError('There is no refreshed rate waiting for approval', 409);
                const refreshedAt = Date.parse(refreshed.refreshed_at);
                if (!Number.isFinite(refreshedAt) || Date.now() - refreshedAt > 7 * 24 * 60 * 60 * 1000)
                    throw new CheckoutError('The refreshed ShipBubble rate expired; request a new retry first', 409);

                const options = Array.isArray(refreshed.options) ? refreshed.options : [];
                const selected = selection.service_code || selection.courier_id
                    ? options.find((option) =>
                        String(option.service_code) === String(selection.service_code) &&
                        String(option.courier_id) === String(selection.courier_id))
                    : refreshed.selected_option;
                if (!selected)
                    throw new CheckoutError('Choose a courier and service from the refreshed options', 422);

                const quoteData = quoteDataWith(quote, {
                    request_token: refreshed.request_token,
                    service_code: selected.service_code,
                    courier_id: String(selected.courier_id),
                    courier_name: selected.courier_name,
                    rebooking: {
                        ...refreshed,
                        selected_option: selected,
                        approved_at: new Date().toISOString(),
                        approved_by_user_id: actorUserId,
                    },
                });
                await client.query(
                    `UPDATE shipbubble_rate_quotes
                     SET request_token = $2, amount = $3, currency = $4,
                         service_code = $5, courier_id = $6, courier_name = $7,
                         quote_data = $8::jsonb, booking_status = 'pending',
                         processing_until = NULL, booking_error = NULL
                     WHERE id = $1`,
                    [quote.id, refreshed.request_token, selected.amount,
                        selected.currency, selected.service_code,
                        String(selected.courier_id), selected.courier_name,
                        JSON.stringify(quoteData)]
                );
                return {
                    status: 'queued', quote_id: quote.id,
                    accepted_amount: selected.amount, currency: selected.currency,
                };
            });
        }

        const quote = await transaction(pool, async (client) => {
            const current = await lockedQuote(client, quoteId);
            if (current.booking_status === 'pending' || current.booking_status === 'processing')
                return { alreadyQueued: true, id: current.id };
            if (current.booking_status === 'completed')
                return { alreadyBooked: true, id: current.id };
            if (current.booking_status !== 'failed')
                throw new CheckoutError('Only a definitively failed label booking can be retried this way', 409);
            const { rows: claimed } = await client.query(
                `UPDATE shipbubble_rate_quotes
                 SET booking_status = 'processing',
                     processing_until = NOW() + INTERVAL '2 minutes',
                     quote_data = quote_data || jsonb_build_object(
                         'retry_requested_by_user_id', $2::integer,
                         'retry_requested_at', NOW()
                     )
                 WHERE id = $1 AND booking_status = 'failed'
                 RETURNING *`,
                [current.id, actorUserId]
            );
            return claimed[0];
        });
        if (quote.alreadyQueued) return { status: 'already_queued', quote_id: quote.id };
        if (quote.alreadyBooked) return { status: 'already_booked', quote_id: quote.id };

        try {
            const { response, requestBody } = await requestFreshRatesForQuote(quote);
            const data = response?.data;
            const requestToken = data?.request_token;
            const couriers = Array.isArray(data?.couriers) ? data.couriers : [];
            if (!requestToken)
                throw new ShipbubbleError('ShipBubble did not return a fresh request token', 502);
            const courier = couriers.find((rate) =>
                String(rate.courier_id) === String(quote.courier_id) &&
                String(rate.service_code) === String(quote.service_code)
            );
            const options = couriers
                .filter((rate) => rate?.courier_id !== undefined && rate?.service_code)
                .map((rate) => ({
                    courier_id: String(rate.courier_id),
                    service_code: String(rate.service_code),
                    courier_name: String(rate.courier_name ?? rate.service_code),
                    amount: String(rate.rate_card_amount ?? rate.total ?? ''),
                    currency: String(rate.rate_card_currency ?? rate.currency ?? quote.currency),
                    service_type: rate.service_type ?? null,
                }))
                .filter((rate) => {
                    if (rate.currency !== String(quote.currency)) return false;
                    try { minorUnits(rate.amount); return true; } catch { return false; }
                });
            if (!courier) {
                const refreshed = {
                    request_token: requestToken,
                    refreshed_at: new Date().toISOString(),
                    options,
                };
                const updatedData = quoteDataWith(quote, {
                    rate_request: requestBody,
                    request_token: requestToken,
                    rebooking: refreshed,
                });
                await pool.query(
                    `UPDATE shipbubble_rate_quotes
                     SET quote_data = $2::jsonb, booking_status = 'needs_review', processing_until = NULL,
                         booking_error = $3
                     WHERE id = $1 AND booking_status = 'processing'`,
                    [quote.id, JSON.stringify(updatedData), 'The original courier option is no longer available at the new rate request']
                );
                return { status: 'courier_unavailable', quote_id: quote.id, options };
            }

            const amount = String(courier.rate_card_amount ?? courier.total ?? '');
            const currency = String(courier.rate_card_currency ?? courier.currency ?? quote.currency);
            if (!amount || minorUnits(amount) < 0)
                throw new Error('ShipBubble returned an invalid rate for the selected courier');
            const updatedData = quoteDataWith(quote, {
                rate_request: requestBody,
                request_token: requestToken,
            });
            const rateChanged = minorUnits(amount) !== minorUnits(quote.amount) || currency !== quote.currency;
            if (rateChanged) {
                const refreshed = {
                    request_token: requestToken,
                    refreshed_at: new Date().toISOString(),
                    selected_option: options.find((option) =>
                        option.service_code === String(courier.service_code) &&
                        option.courier_id === String(courier.courier_id)),
                    options,
                };
                await pool.query(
                    `UPDATE shipbubble_rate_quotes
                     SET quote_data = $2::jsonb, booking_status = 'needs_review',
                         processing_until = NULL,
                         booking_error = 'Refreshed rate differs from the original; admin approval is required'
                     WHERE id = $1 AND booking_status = 'processing'`,
                    [quote.id, JSON.stringify({ ...updatedData, rebooking: refreshed })]
                );
                return {
                    status: 'rate_change_requires_approval', quote_id: quote.id,
                    original_amount: quote.amount, refreshed_amount: amount, currency,
                };
            }

            await enqueueUpdatedQuote(quote.id, {
                requestToken, amount, currency, quoteData: updatedData,
            });
            return { status: 'queued', quote_id: quote.id, amount, currency };
        } catch (error) {
            await pool.query(
                `UPDATE shipbubble_rate_quotes
                 SET booking_status = 'failed', processing_until = NULL,
                     booking_error = $2
                 WHERE id = $1 AND booking_status = 'processing'`,
                [quote.id, String(error.message || error).slice(0, 500)]
            );
            throw error;
        }
    }
}

export default ShipbubbleLabel;
