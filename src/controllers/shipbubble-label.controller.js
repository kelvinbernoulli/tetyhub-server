import ShipbubbleLabel from '#models/shipbubble-label.model.js';
import ERROR_CODES from '#utils/error.codes.js';
import { respondWithError, respondWithSuccess } from '#utils/response.js';
import { CheckoutError } from '#utils/checkout.js';
import { ShipbubbleError } from '#services/shipbubble.service.js';

const quoteIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function getLabelBookingIssues(req, res) {
    try {
        const { offset, limit } = req.pagination;
        const result = await ShipbubbleLabel.getBookingIssues({ offset, limit });
        return respondWithSuccess(
            res,
            200,
            'ShipBubble label booking issues fetched',
            {
                data: result.rows,
                total_count: result.total,
                offset,
                limit,
            }
        );
    } catch (error) {
        console.error('Error fetching ShipBubble label booking issues:', error);
        return respondWithError(
            res,
            500,
            'Unable to fetch ShipBubble label booking issues',
            ERROR_CODES.INTERNAL_SERVER_ERROR
        );
    }
}

export async function retryLabelBooking(req, res) {
    const quoteId = req.params.quoteId;
    if (!quoteIdPattern.test(quoteId))
        return respondWithError(res, 400, 'Invalid ShipBubble quote ID', ERROR_CODES.VALIDATION_ERROR);
    const body = req.body ?? {};
    if (typeof body.accept_rate_change !== 'undefined' &&
        typeof body.accept_rate_change !== 'boolean')
        return respondWithError(res, 400, 'accept_rate_change must be a boolean', ERROR_CODES.VALIDATION_ERROR);
    for (const key of ['service_code', 'courier_id']) {
        if (typeof body[key] !== 'undefined' &&
            (typeof body[key] !== 'string' || !body[key].trim() || body[key].length > 100))
            return respondWithError(res, 400, `${key} must be a non-empty string`, ERROR_CODES.VALIDATION_ERROR);
    }
    if ((body.service_code && !body.courier_id) || (!body.service_code && body.courier_id))
        return respondWithError(res, 400, 'service_code and courier_id must be supplied together', ERROR_CODES.VALIDATION_ERROR);

    try {
        const result = await ShipbubbleLabel.retryBooking(
            quoteId,
            body.accept_rate_change === true,
            { service_code: body.service_code, courier_id: body.courier_id },
            req.auth?.userId ?? req.session?.user?.id ?? null
        );
        if (['rate_change_requires_approval', 'courier_unavailable'].includes(result.status))
            return res.status(409).json({
                success: false,
                message: result.status === 'courier_unavailable'
                    ? 'The originally selected courier is unavailable; select an option from the refreshed rates'
                    : 'The refreshed ShipBubble rate needs explicit approval',
                result,
                code: ERROR_CODES.RESOURCE_CONFLICT,
            });
        const status = result.status === 'queued' ? 202 : 200;
        return respondWithSuccess(res, status, result.status === 'queued'
            ? 'ShipBubble label retry queued'
            : result.status === 'already_booked'
                ? 'ShipBubble label was already booked'
                : 'ShipBubble label retry is already queued', result);
    } catch (error) {
        if (error instanceof CheckoutError)
            return respondWithError(res, error.code, error.message, ERROR_CODES.VALIDATION_ERROR);
        const status = error instanceof ShipbubbleError ? error.status : 500;
        console.error('ShipBubble label retry failed:', quoteId, error.message);
        return respondWithError(
            res,
            status,
            status >= 500 ? 'Unable to refresh ShipBubble rates right now' : error.message,
            status >= 500 ? ERROR_CODES.EXTERNAL_SERVICE_ERROR : ERROR_CODES.VALIDATION_ERROR
        );
    }
}
