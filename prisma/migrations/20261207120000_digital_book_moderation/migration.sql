ALTER TABLE products
    ADD COLUMN book_review_status TEXT NOT NULL DEFAULT 'not_required',
    ADD COLUMN book_reviewed_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN book_reviewed_at TIMESTAMPTZ(3),
    ADD COLUMN book_review_note TEXT,
    ADD CONSTRAINT products_book_review_status_check
        CHECK (book_review_status IN ('not_required', 'pending', 'approved', 'rejected'));

-- Existing digital listings must pass review before remaining publicly visible.
UPDATE products
SET book_review_status = 'pending'
WHERE is_digital = true;

CREATE INDEX products_pending_book_review_idx
    ON products (updated_at DESC, id DESC)
    WHERE is_digital = true AND book_review_status = 'pending' AND deleted_at IS NULL;

INSERT INTO admin_types (admin_type, slug, description, scope, is_system, status)
VALUES ('Books', 'books', 'Review and approve digital books for sale', 'platform', true, true)
ON CONFLICT (slug) DO UPDATE SET
    description = EXCLUDED.description,
    scope = 'platform',
    is_system = true,
    status = true,
    updated_at = CURRENT_TIMESTAMP;
