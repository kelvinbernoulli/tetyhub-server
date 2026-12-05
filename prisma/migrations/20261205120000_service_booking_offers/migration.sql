BEGIN;

-- Payments are not collected for service bookings in the bargaining flow.
ALTER TABLE service_bookings
    ALTER COLUMN payment_method DROP NOT NULL,
    ALTER COLUMN location DROP NOT NULL,
    ALTER COLUMN payment_status SET DEFAULT 'not_required';

CREATE TABLE service_booking_offers (
    id SERIAL PRIMARY KEY,
    booking_id INTEGER NOT NULL REFERENCES service_bookings(id) ON DELETE CASCADE,
    customer_id INTEGER REFERENCES users(id) ON DELETE RESTRICT,
    vendor_id INTEGER REFERENCES vendors(id) ON DELETE RESTRICT,
    offer_amount NUMERIC(10,2) NOT NULL CHECK (offer_amount > 0),
    message TEXT,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'countered', 'accepted', 'declined', 'withdrawn')),
    response_note TEXT,
    created_at TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
    responded_at TIMESTAMPTZ(3),
    CHECK (
        (customer_id IS NOT NULL AND vendor_id IS NULL)
        OR (customer_id IS NULL AND vendor_id IS NOT NULL)
    )
);

CREATE UNIQUE INDEX service_booking_offers_one_pending_per_booking_idx
    ON service_booking_offers(booking_id) WHERE status = 'pending';
CREATE INDEX service_booking_offers_booking_id_id_idx
    ON service_booking_offers(booking_id, id);

-- Preserve the current booking amount as an offer for existing requests.
INSERT INTO service_booking_offers
    (booking_id, customer_id, offer_amount, status, created_at, responded_at)
SELECT id, user_id, total,
       CASE WHEN booking_status = 'pending' THEN 'pending' ELSE 'accepted' END,
       COALESCE(created_at, NOW()),
       CASE WHEN booking_status = 'pending' THEN NULL ELSE COALESCE(updated_at, NOW()) END
FROM service_bookings
WHERE booking_status IN ('pending', 'accepted', 'confirmed', 'active', 'completed')
  AND total > 0;

-- The former accepted state only meant the vendor approved payment. With payments
-- out of scope, treat that prior approval as an agreed booking.
UPDATE service_bookings
SET booking_status = 'confirmed', reservation_expires_at = NULL, updated_at = NOW()
WHERE booking_status = 'accepted';

UPDATE service_bookings
SET payment_status = 'not_required'
WHERE payment_status = 'unpaid';

COMMIT;
