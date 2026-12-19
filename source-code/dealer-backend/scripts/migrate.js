import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import pg from 'pg';

// Applies every migrations/*.sql in filename order. Each migration is
// written to be idempotent, so re-running on every start is safe.
// Admin accounts are NOT created here — use scripts/create-agent.js with
// your own password. (A hard-coded default admin used to be created here.)

const dir = path.resolve(process.cwd(), 'migrations');
const files = fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort();

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false }
});

await client.connect();
try {
  for (const file of files) {
    console.log(`Applying ${file}...`);
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    await client.query(sql);
  }
  console.log('Migrations completed.');
} catch (err) {
  console.error('Migration failed:', err.message);
  process.exit(1);
} finally {
  await client.end();
}
