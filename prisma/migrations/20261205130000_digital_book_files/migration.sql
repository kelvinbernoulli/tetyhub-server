CREATE TABLE "product_digital_files" (
    "product_id" INTEGER NOT NULL,
    "s3_object_key" TEXT NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "file_size_bytes" BIGINT NOT NULL,
    "uploaded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_digital_files_pkey" PRIMARY KEY ("product_id"),
    CONSTRAINT "product_digital_files_s3_object_key_key" UNIQUE ("s3_object_key"),
    CONSTRAINT "product_digital_files_product_id_fkey"
        FOREIGN KEY ("product_id") REFERENCES "products"("id")
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "product_digital_files_file_size_bytes_check"
        CHECK ("file_size_bytes" > 0)
);
