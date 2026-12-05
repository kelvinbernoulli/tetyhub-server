import pool from '#services/pg_pool.js';

export class Category {

    static async create(value) {
        const { name, description, image, type } = value;
        const slug = name.toLowerCase().replace(/\s+/g, '-');
        const result = await pool.query(`
            INSERT INTO categories
                (name, slug, description, type, image, status)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING *`,
            [name, slug, description ?? null, type ?? null, image ?? null, true]
        );
        return result;
    }

    static async update(categoryId, value = {}) {
        const id = Number(categoryId);
        if (!Number.isInteger(id) || id <= 0) {
            throw new Error('A valid category ID is required');
        }

        const allowed = ['name', 'slug', 'description', 'image', 'status', 'type'];
        const fields = [];
        const values = [];

        const updateData = { ...value };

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

        const idIdx = fields.length + 1;

        try {
            const { rows } = await pool.query(
                `
                    UPDATE categories
                    SET ${fields.join(', ')}, updated_at = NOW()
                    WHERE id = $${idIdx}
                    RETURNING *
                `,
                [...values, id]
            );

            return rows[0] ?? null;
        } catch (error) {
            console.error(`Error updating category:`, error);
            throw error;
        }
    }

    static async fetch({ limit = 20, offset = 0, type = null } = {}) {
        const result = await pool.query(`
            SELECT * FROM categories
            WHERE status = true
              AND ($1::text IS NULL OR type::text = $1
                   OR ($1 = 'product' AND type::text = 'both')
                   OR ($1 = 'service' AND type::text = 'both'))
            ORDER BY created_at DESC
            LIMIT $2 OFFSET $3`,
            [type, limit, offset]
        );
        return result;
    }

    static async duplicateCheck(categoryName) {
        const { rows } = await pool.query(`
            SELECT * FROM categories
            WHERE name = $1
            LIMIT 1`,
            [categoryName]
        );
        return rows[0] ?? null;
    }


    static async fetchById(categoryId) {
        const { rows } = await pool.query(`
            SELECT * FROM categories
            WHERE id = $1 
            LIMIT 1`,
            [categoryId]
        );
        return rows[0] ?? null;
    }

    static async delete(categoryId) {
        const { rows } = await pool.query(`
            DELETE categories
            WHERE id = $1
            RETURNING id`,
            [categoryId]
        );
        return rows[0] ?? null;
    }
}

export default Category;
