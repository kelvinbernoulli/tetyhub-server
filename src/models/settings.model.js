import pool from "#services/pg_pool.js";

export class Settings {
    static async upsert(vendorId, data) {
        const { store_name, phone_one, phone_two, email, twitter, instagram, linkedIn, snapchat } = data;
        const queryText = `UPSERT vendor_settings WHERE vendor_id = ${vendorId} SET store_name, phone_one, phone_two, email, twitter, 
                        instagram, linkedIn, snapchat`;
        const result = await pool.query(queryText,[
            store_name,
            phone_one,
            phone_two,
            email,
            twitter,
            instagram,
            linkedIn,
            snapchat
        ]);
        return result;
    }

    static async generalUpsert(data) {
        const { store_name, phone_one, phone_two, email, twitter, instagram, linkedIn, snapchat } = data;
        const queryText = `UPSERT settings SET store_name, phone_one, phone_two, email, twitter, instagram, linkedIn, snapchat`;
        const result = await pool.query(queryText, [
            store_name,
            phone_one,
            phone_two,
            email,
            twitter,
            instagram,
            linkedIn,
            snapchat
        ]);
        return result;
    }

    static async fetch(vendorId) {
        const queryText = `SELECT * FROM vendor_settings WHERE vendor_id = $1 LIMIT 1`;
        const result = await pool.query(queryText,[vendorId]);
        return result;
    }
}

export default Settings;