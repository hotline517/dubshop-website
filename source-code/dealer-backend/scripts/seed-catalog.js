import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import pg from 'pg';

// One-time copy of the current static catalog files (assets/js/products.js,
// mags-data.js, x4-data.js) into the catalog_items table, so the Admin
// Panel edits the same products the website shows.
//
// Safe by design: a catalog that already has items in the database is
// skipped, never overwritten. Without --apply it only reports what it
// would do.   Usage: node scripts/seed-catalog.js [--apply]

const apply = process.argv.includes('--apply');
const root = path.resolve(process.env.SITE_ROOT || '..', 'assets', 'js');
const SOURCES = [
  { kind: 'tire', file: 'products.js', name: 'TIRE_ROWS' },
  { kind: 'mag', file: 'mags-data.js', name: 'MAG_ROWS' },
  { kind: 'fourxfour', file: 'x4-data.js', name: 'X4_ROWS' },
];

function loadRows({ file, name }) {
  const code = fs.readFileSync(path.join(root, file), 'utf8') + `\n;globalThis.__rows = ${name};`;
  const ctx = {}; vm.createContext(ctx); vm.runInContext(code, ctx, { timeout: 2000 });
  return ctx.__rows;
}

const target = new URL(process.env.DATABASE_URL);
console.log(`Target database: ${target.hostname}/${target.pathname.slice(1)} ${apply ? '(APPLY)' : '(dry run)'}`);

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false }
});
await client.connect();
try {
  for (const src of SOURCES) {
    const rows = loadRows(src);
    const { rows: [{ n }] } = await client.query('select count(*)::int as n from catalog_items where kind = $1', [src.kind]);
    if (n > 0) { console.log(`${src.kind}: ${n} items already in the database — skipped.`); continue; }
    const ids = new Set(rows.map(r => r.id));
    if (ids.size !== rows.length) throw new Error(`${src.file} has duplicate ids — fix the file first.`);
    console.log(`${src.kind}: ${rows.length} items from ${src.file}${apply ? ' — inserting' : ''}`);
    if (!apply) continue;
    await client.query('BEGIN');
    try {
      let order = 0;
      for (const r of rows) {
        const { id, ...data } = r;
        await client.query('insert into catalog_items (id, kind, data, sort_order) values ($1,$2,$3,$4)',
          [String(id), src.kind, JSON.stringify(data), ++order]);
      }
      await client.query('COMMIT');
    } catch (e) { await client.query('ROLLBACK'); throw e; }
  }
} finally {
  await client.end();
}
