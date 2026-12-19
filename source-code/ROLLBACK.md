# DubShop — launch backup and rollback plan

Prepared 30 Nov 2026 for the first deploy of the admin/catalog rework.
Nothing here has been run against production yet.

## 0. Before anything else (security blockers)

Production currently serves the backend folder from the static website
host (`https://silverwind.website/dealer-backend/...`), including the
backend `.env` file. Until that is fixed and every secret in it is
replaced, a backup or rollback does not make the site safe.

1. On the VPS that serves silverwind.website (`server1.silverwind.website`,
   nginx), find the real web root with `nginx -T | grep -E 'server_name|root '`
   and move `dealer-backend/`, `dealer-application/` and the `.md` files to a
   dated folder outside the web root. Add `deploy/nginx-dubshop-security.conf`,
   run `nginx -t`, reload only if it passes.
2. In Render: change the database password (or create a new database
   user) and set a new long random `JWT_SECRET`. Changing `JWT_SECRET`
   signs everyone out — expected.
3. Check the live `agents` table for `admin@silverwind.website` and
   disable it or set a new password (`scripts/create-agent.js` updates
   the password for an existing email).

## 1. Take a verified backup (before deploying)

Run from your own computer. Never paste the connection string into chat,
tickets or logs; keep it in an environment variable.

```bash
export PROD_DATABASE_URL='...'          # from the Render dashboard, set in your terminal only
pg_dump "$PROD_DATABASE_URL" --format=custom --no-owner --file=dubshop-prod-$(date +%Y%m%d-%H%M).dump
```

Verify the backup actually restores (into a scratch local database):

```bash
createdb dubshop_restore_check
pg_restore --no-owner --dbname=dubshop_restore_check dubshop-prod-*.dump
psql -d dubshop_restore_check -c "select count(*) from agents; select count(*) from dealer_applications;"
dropdb dubshop_restore_check
```

Also archive the current web root on the VPS, outside the web root
(for example `tar czf /root/dubshop-webroot-$(date +%Y%m%d).tgz -C <web root> .`).
That is the previous working front-end deployment.

If the Render database is on a paid plan, also note the latest automatic
backup / point-in-time recovery time shown in the dashboard. Free plans
have no automatic backups, and Render deletes expired free databases.

## 2. Previous working deployment reference

| Part | Previous version | Where |
|---|---|---|
| Backend (Render) | the commit/deploy currently live on Render | Render dashboard → Deploys (note its id before deploying) |
| Static site | current files in the VPS web root | the tarball from step 1 |
| Code snapshot before this rework | full copy (no images) | `../dubshop-backups/2026-11-30-before-admin-repair/` |

## 3. Database compatibility

The new code adds only one migration, `migrations/0005_uploads_pricing.sql`.
It is additive: a new enum `upload_purpose` and two new tables
(`uploaded_files`, `catalog_price_history`). It does not change or
delete any existing table, column or row.

`scripts/seed-catalog.js --apply` inserts rows into `catalog_items`
(a table that already exists from 0004 and that the old code never read).
It skips any catalog that already has rows.

Result: rolling the code back to the previous version does NOT require a
database rollback — the old code ignores the new tables and rows.

Do not run a "down" migration that drops `uploaded_files`: it would
delete every uploaded photo and pricelist, which exist nowhere else.

## 4. Rollback procedure

Backend (Render):
1. Render dashboard → the web service → Deploys → previous deploy →
   "Rollback". (Or redeploy the previous commit.)
2. WARNING: the previous `scripts/migrate.js` re-creates the default
   admin account with a password printed in its source on every start.
   If you roll back, first make sure that account is disabled, or roll
   back to a build whose `migrate.js` no longer contains that code.
3. Check `GET /api/health` returns `{"ok":true}`.

Static site:
1. Restore the web root from the tarball made in step 1.
2. Do NOT put `dealer-backend/` back into the web root.

Database (only if data was damaged — normally not needed):
1. Restore into a NEW database first: `pg_restore --dbname=<new db> dubshop-prod-<date>.dump`.
2. Check it, then point `DATABASE_URL` at it in Render. Never restore on
   top of the live database.
3. Anything uploaded or edited after the backup time is lost in this case.

## 5. After deploying (smoke test, read-only first)

- `/api/health` → 200
- Home, Mags, Tires, 4x4, Tire Calculator load; no console errors
- `/dealer-backend/.env`, `/dealer-backend/src/server.js` → 404 on both hosts
- Admin login works; one test price change on a non-critical product,
  confirm it shows on the public page, then change it back
- Admin → Pricelists shows the storage line
