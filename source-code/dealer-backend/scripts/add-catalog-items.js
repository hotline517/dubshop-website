import fs from 'fs';
import pg from 'pg';

// Adds NEW catalog items from a JSON file to the catalog_items table.
// Additive only: an id that already exists is skipped, never overwritten;
// nothing is deleted. Without --apply it only reports what it would do.
// Usage: node scripts/add-catalog-items.js <kind> <file.json> [--apply]
//   e.g. node scripts/add-catalog-items.js mag data/drive-mags-2026-12-03.json

const [kind, file] = process.argv.slice(2).filter(a => !a.startsWith('--'));
const apply = process.argv.includes('--apply');
if (!['tire', 'mag', 'fourxfour'].includes(kind) || !file) {
  console.error('Usage: node scripts/add-catalog-items.js <tire|mag|fourxfour> <file.json> [--apply]');
  process.exit(2);
}
const items = JSON.parse(fs.readFileSync(file, 'utf8'));
const target = new URL(process.env.DATABASE_URL);
console.log(`Target database: ${target.hostname}/${target.pathname.slice(1)} ${apply ? '(APPLY)' : '(dry run)'}`);

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false }
});
await client.connect();
try {
  const { rows: existing } = await client.query('select id from catalog_items where kind = $1', [kind]);
  const have = new Set(existing.map(r => r.id));
  const fresh = items.filter(r => !have.has(String(r.id)));
  console.log(`${kind}: ${items.length} in file, ${items.length - fresh.length} already in the database (skipped), ${fresh.length} new`);
  if (apply && fresh.length) {
    const { rows: [{ m }] } = await client.query('select coalesce(max(sort_order),0)::int as m from catalog_items where kind = $1', [kind]);
    let order = m;
    await client.query('BEGIN');
    try {
      for (const r of fresh) {
        const { id, ...data } = r;
        await client.query('insert into catalog_items (id, kind, data, sort_order) values ($1,$2,$3,$4) on conflict (id) do nothing',
          [String(id), kind, JSON.stringify(data), ++order]);
      }
      await client.query('COMMIT');
      console.log(`Inserted ${fresh.length}.`);
    } catch (e) { await client.query('ROLLBACK'); throw e; }
  }
} finally {
  await client.end();
}
