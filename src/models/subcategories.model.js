import pool from "#services/pg_pool.js";

export class Subcategory {
    static async create(data) {
        const { name, category_id, image, description } = data;
        const slug = name.toLowerCase().replace(/\s+/g, '-');
        const result = await pool.query(`
            INSERT INTO subcategories
                (name, slug, category_id, image, status, description)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING *`,
            [name, slug, category_id, image ?? null, true, description ?? null]
        );
        return result;
    }

    static async update(subcategoryId, data) {
        const allowed = ['name', 'slug', 'category_id', 'description', 'image', 'status'];
        const fields = [];
        const values = [];

         const updateData = { ...data };

        if (updateData.name && !updateData.slug) {
            updateData.slug = updateData.name
                .toLowerCase()
                .trim()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-+|-+$/g, '');
        }

        for (const key of allowed) {
            if (updateData[key] !== undefined) {
                fields.push(`${key} = $${fields.length + 1}`);
                values.push(updateData[key]);
            }
        }

        if (fields.length === 0) {
            throw new Error('No fields to update');
        }

        // subcategoryId and vendorId appended after dynamic fields
        const idIdx = fields.length + 1;

        const { rows } = await pool.query(`
                UPDATE subcategories
                SET ${fields.join(', ')}, updated_at = NOW()
                WHERE id = $${idIdx}
                RETURNING *`,
            [...values, subcategoryId]
        );

        return rows[0] ?? null; 
    }

    static async fetch({limit = 10, offset = 0, category_id = null}) {
        const { rows } = await pool.query(`
            SELECT sc.* FROM subcategories sc
            JOIN categories c ON c.id = sc.category_id
            WHERE sc.status = true AND c.status = true
              AND ($1::int IS NULL OR sc.category_id = $1)
            ORDER BY sc.created_at DESC
            LIMIT $2 OFFSET $3`,
            [category_id, limit, offset]
        );
        return rows ?? null;
    }

    static async fetchById(subcategoryId) {
        const { rows } = await pool.query(`
            SELECT * FROM subcategories
            WHERE id = $1
            LIMIT 1`,
            [subcategoryId]
        );
        return rows;
    }

    static async delete(subcategoryId) {
        const { rows } = await pool.query(`
            UPDATE subcategories
            SET deleted_at = NOW()
            WHERE id = $1
            RETURNING id`,
            [subcategoryId]
        );
        return rows[0] ?? null; // null = not found or already deleted
    }
}

export default Subcategory;
