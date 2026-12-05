# Service bookings

Service bookings are separate from product orders. Payments are currently out
of scope for service bookings. Customers and vendors negotiate the service
amount before the booking is confirmed.

## Bargaining flow

1. The customer requests an available slot with an opening `offer_amount`.
   That offer is sent to the vendor and the slot is held for up to 24 hours,
   capped at the service start time.
2. The recipient of the current offer can accept, counter with another amount,
   or decline. Every offer is retained in the booking's `offers` history.
3. An accepted offer sets the booking's agreed `total` and changes its status
   to `confirmed`. No payment is initialized or required.
4. A confirmed booking can be started at or after its scheduled time and
   completed at or after its end. Future confirmed bookings can be rescheduled
   using the existing proposal flow.

Booking creation returns HTTP 201. New bookings have `payment_status` set to
`not_required`. Vendor commission is calculated from the agreed amount, but
no payment or vendor ledger credit is created by agreeing to an amount.

## Customer API

Paths use the existing `/v1/api` prefix (or configured API version).
Authenticated mutations require the session CSRF token in `X-CSRF-Token`.

- `GET /services/:serviceId/availability?scheduled_for=2027-01-15T10%3A00%3A00Z`
  returns the listed price, currency, end time, location type, and remaining
  capacity. Availability is advisory; booking creation checks it again.
- `POST /service/book` starts a negotiation:

  ```json
  {
    "service_id": 3,
    "scheduled_for": "2027-01-15T10:00:00Z",
    "offer_amount": 4500,
    "offer_message": "Can you do this for 4,500?",
    "idempotency_key": "4691a072-9c05-4555-a9d8-7c20753e2131",
    "location": "12 Example Street",
    "note": "Initial consultation"
  }
  ```

  Supply `location` when the service takes place at the customer's location.
  Amounts must be positive and have at most two decimal places. Times require
  an explicit UTC offset or `Z`, must be in the future and within one year.
  Reuse the same UUID idempotency key and payload on retries; a different
  payload with the same key returns 409.
- `GET /bookings` and `GET /bookings/:bookingId` return the customer's bookings
  and their offer history.
- `POST /bookings/:bookingId/offer-response` responds to the current vendor
  offer. Accept with `{ "action": "accept" }`, counter with
  `{ "action": "counter", "amount": 4700, "message": "..." }`, or decline
  with `{ "action": "decline", "reason": "..." }`.
- `PATCH /bookings/:bookingId/reschedule` responds to a vendor proposal with
  `{ "accept": true }` or `{ "accept": false }`. Accepting rechecks capacity.
- `PATCH /bookings/:bookingId/cancel` with `{ "reason": "Plans changed" }`
  cancels a pending, negotiating, or confirmed booking before its start.

The customer can respond only when the pending offer was made by the vendor.
The booking status is `pending` for the initial customer offer, `negotiating`
while counteroffers are exchanged, and `confirmed` once an offer is accepted.
The `offers` list identifies each offer's proposer and whether it is pending,
countered, accepted, declined, or withdrawn.

## Vendor API

Under `/v1/api/vendor`, using the authenticated vendor scope and service
permissions:

- `GET /bookings` and `GET /bookings/:bookingId` list only that vendor's
  bookings and offer histories.
- `POST /bookings/:bookingId/offer-response` accepts, counters, or declines
  the current customer offer using the same JSON actions as the customer API.
  The vendor can respond only when the pending offer was made by the customer.
- `PATCH /bookings/:bookingId/reschedule` proposes a time. Only one proposal
  can be pending; the buyer must accept it before the confirmed time changes.
- `PATCH /bookings/:bookingId/status` with `{ "status": "active" }` starts a
  confirmed booking at or after its scheduled start. `completed` is allowed
  from active at or after its scheduled end.
- `PATCH /bookings/:bookingId/cancel` with a reason cancels pending,
  negotiating, or confirmed bookings.

## Capacity, expiry, and migration

Service-row locks serialize overlapping reservations and reschedule approval.
Capacity includes pending and negotiating bookings until their reservation
expires, confirmed and active bookings, and session buffers. A proposed time
does not reserve capacity until the buyer accepts it; approval rechecks
availability. The 30-second checkout worker expires negotiations that reach
their reservation deadline.

Apply the new `20261205120000_service_booking_offers` Prisma migration before
deploying. It creates the offer history table, marks payments as not required
by default, preserves an offer record for existing requests, and converts old
vendor-accepted unpaid bookings to confirmed bookings.
