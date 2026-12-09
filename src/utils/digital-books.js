// Use in public catalog, cart, and checkout queries. Vendor and admin reads
// intentionally do not use this condition.
export const publicBookEligibilitySql = (productAlias = 'p') =>
    `(${productAlias}.is_digital = false OR (
        ${productAlias}.book_review_status = 'approved'
        AND EXISTS (
            SELECT 1 FROM product_digital_files book_file
            WHERE book_file.product_id = ${productAlias}.id
        )
    ))`;
