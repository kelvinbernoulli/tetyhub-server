# Digital books

Books use the existing `products` model. Create the product with
`is_digital: true`; use `name` for the title, `description` for book details,
`thumbnail` for the cover, `price` for the sale price, and `attributes` for
optional fields such as author, publisher, ISBN, and language. Select the
required `category_id`, then optionally `subcategory_id` and
`childcategory_id`. The product API verifies that each selected category is
active and belongs to its parent. Digital products do not require shipping
measurements or a ShipBubble category. Digital products have inventory
tracking disabled by default; vendors can enable it and provide `stock` if
they need to limit sales.

## Category selectors

- `GET /v1/api/categories?type=product` returns active product and shared
  categories.
- `GET /v1/api/subcategories?category_id={category_id}` filters subcategories
  to the selected category.
- `GET /v1/api/childcategories?subcategory_id={subcategory_id}` filters child
  categories to the selected subcategory.

These category routes use the existing session authentication behavior.

## Vendor PDF management

Create the digital product first, then upload its PDF:

```http
PUT /v1/api/vendor/product/{product_id}/digital-file
Content-Type: multipart/form-data
```

Use one file field named `file`. Uploads are limited to 25 MiB and checked for
the PDF MIME type, `.pdf` filename, and `%PDF-` file signature. Replacing the
file removes the previous S3 object after the new file record is committed.
Vendor product responses include `digital_file` metadata, never the S3 key.

`DELETE /v1/api/vendor/product/{product_id}/digital-file` removes the attached
PDF if it has not been sold. Once there is a paid purchase, the PDF cannot be
removed or replaced; vendors can archive the listing to stop future sales.
Both vendor routes use the existing vendor authentication, permission, and
CSRF middleware.

## Platform review

Every digital book starts in `pending` review. Uploading or replacing its PDF
submits it to the platform book reviewers; changing its customer-facing book
details also sends an approved book back for review. Public listings, product
detail, wishlist, cart, and checkout only expose books that have an approved
review, an active listing, and an attached PDF. A vendor can see their own
review state and any rejection note through the vendor product endpoints.
New books remain drafts after approval; the vendor can activate them through
the existing product update endpoint. Rejected books return to draft and must
be edited or have their PDF replaced to submit them again.

Platform admins assigned the `books` permission can use:

- `GET /v1/api/admin/books/review-queue?offset=0&limit=20`
- `GET /v1/api/admin/books/{product_id}/review`
- `GET /v1/api/admin/books/{product_id}/file` to preview the private PDF
- `PATCH /v1/api/admin/books/{product_id}/review` with
  `{ "decision": "approved" }` or
  `{ "decision": "rejected", "review_note": "Explain what needs to change." }`

The new migration creates the platform-scoped `books` permission resource and
moves existing digital products into pending review. A super admin can grant
the designated reviewer `can_read` and `can_update` on this resource using the
existing admin permission controls. Reviewers receive an email when a book is
submitted or resubmitted, and the vendor receives an email when it is approved
or rejected. Emails contain status and book details only; the PDF is previewed
through the authenticated admin endpoint and is never attached to email. Email
delivery uses the existing `MAILER_*` SMTP and `EMAIL_USER` configuration.

## Customer downloads

- `GET /v1/api/my/digital-products` lists books the customer bought.
- `GET /v1/api/products/{product_id}/download` streams the PDF after checking
  that the signed-in customer has a paid order containing that digital product.

The download check also denies access to a refunded order item. The S3 object
key is never returned to the customer. Book files use the existing `S3_BUCKET`
under `products/digital-books/`. Because that bucket also stores public
product images, its bucket policy must deny anonymous reads for the book
prefix while allowing the server's AWS role to upload, download, and delete
those objects. Downloads are streamed through the API after purchase
authorization.

Apply the new Prisma migration with the normal deployment migration process
before enabling these endpoints.
