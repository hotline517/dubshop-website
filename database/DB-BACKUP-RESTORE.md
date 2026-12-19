# Database backup and restore (Render Postgres)

Credentials come from the Render dashboard (Database → Connections). Use them in your own terminal only; never paste them into files, tickets or chat.

## Backup (before every deploy or price import campaign)
```bash
export DATABASE_URL='<from Render dashboard>'   # do not save in shell history files
pg_dump "$DATABASE_URL" --format=custom --no-owner --file="dubshop-$(date +%F-%H%M).dump"
```
Render paid plans also keep daily snapshots (Database → Backups).

## Restore (into a NEW/empty database first, verify, then switch)
```bash
pg_restore --no-owner --clean --if-exists --dbname "$TARGET_DATABASE_URL" dubshop-YYYY-MM-DD-HHMM.dump
```
Never restore over the live database without a fresh backup of it and owner approval.

## Migrations
`0001`–`0006` in this folder are applied automatically and idempotently by `npm start` (`scripts/migrate.js`).
`0006_price_imports.sql` adds: `price_import_batches`, `price_import_rows`, and columns `import_batch_id, sku, source, status` on `catalog_price_history`. It does not change or delete existing data.

## Price-only recovery
Every price change is in `catalog_price_history` (old price, new price, who, when, source, import batch). A wrong import can be undone from the admin panel (Roll back), see `documentation/APPROVAL-AND-ROLLBACK-GUIDE.md`.
