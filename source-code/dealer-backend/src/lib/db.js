import pg from 'pg';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is not set — copy .env.example to .env and fill it in.');
}

// SSL stays on by default (managed hosts such as Render require it).
// Set DATABASE_SSL=false only for a local database without SSL.
export const sslConfig = process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false };

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: sslConfig
});

// Always call through here — never build SQL with string concatenation.
export const query = (text, params) => pool.query(text, params);

export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
