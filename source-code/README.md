# Silverwind / DubShop

Wheels, tires, and 4x4 parts — customer website and internal admin/agent tools.
The public dealer application form was removed on 30 Nov 2026; past
applications stay in the database and remain viewable in the agent portal.

## Structure

```
/
├── index.html              Home
├── shop.html               Tires
├── mags.html               Mags / wheels
├── 4x4.html                4x4 parts
├── admin.html              Admin Panel (admin accounts only)
│
├── assets/
│   ├── css/                Stylesheets
│   ├── js/                 Frontend scripts + catalog data
│   ├── images/             Original product photography (never modified)
│   ├── images-opt/         Smaller copies of large photos
│   └── images-cutout/      Transparent product cut-outs + manifest.json
│
├── tire-calculator/        Tire size comparison tool
├── dealer-portal/          Agent-facing review of past dealer applications
│
└── dealer-backend/         Express + PostgreSQL API
    ├── src/
    │   ├── routes/         API endpoints
    │   ├── lib/            db, auth, validation helpers
    │   └── middleware/     Authorization
    ├── migrations/         SQL schema (run in filename order)
    └── scripts/            migrate, create-agent, seed-catalog
```

## Who uses what

| Surface | Who | Auth |
|---|---|---|
| Website, Tire Calculator, chatbot | Customers | none |
| Dealer Application Portal (`dealer-portal/`) | Agents | email + password |
| Admin Panel (`admin.html`) | Admins only | email + password |

Agent accounts are created by an admin in the Admin Panel's **Agents** tab.
There is no public sign-up.

## Running locally

**1. Backend**

```bash
cd dealer-backend
cp .env.example .env        # then fill in the values
npm install
npm run migrate             # applies migrations/*.sql in order
node scripts/seed-catalog.js           # dry run: shows what it would copy
node scripts/seed-catalog.js --apply   # one-time copy of the static catalog files into the database
npm start                   # listens on PORT (default 4100) and also serves the website
```

Create the first admin account:

```bash
npm run create-agent -- --email=you@example.com --password='<choose one>' --name="Your Name" --role=admin
```

**2. Frontend** — the backend serves the site too: open `http://localhost:4100`.
(The backend's own source, migrations and env files are never served.)

`migrate` no longer creates a default admin account — create one with the
command above. Always test against a local database (for example
`createdb dubshop_test`), never the live one.

## Environment variables

Backend only (`dealer-backend/.env`). Never commit this file; never expose
these to frontend code.

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `JWT_SECRET` | yes | Long random string; signs agent session tokens |
| `ALLOWED_ORIGINS` | yes | Comma-separated origins allowed to call the API |
| `DATABASE_SSL` | no | SSL is on by default; set `false` only for a local database without SSL |
| `PORT` | no | Defaults to 4100 |
| `NODE_ENV` | no | `production` enables secure cookies |

**Backend requires Node.js 16 or newer** (the `pg`, `helmet`, and
`express-rate-limit` packages all declare `>= 16`).

## API base URL

The frontend resolves the API from one place: `assets/js/api-config.js`.
It auto-detects the environment — localhost uses the local backend, any
real domain uses production. To go live, set `PRODUCTION_API_BASE` there.
That is the only line that changes between environments.

## Central inventory

Stock and price live in one place: the `inventory_products` table, managed
in the Admin Panel's **Inventory** tab (CSV import, manual edits, and full
change history). A website product opts into live data by setting its
**Linked inventory SKU**; unlinked products use their own stored values.

## Notes

- The storefront catalog (tires, mags, 4x4) lives in the `catalog_items`
  table and is edited in the Admin Panel's Tires / Mags / 4x4 tabs. Every
  catalog price change is recorded in `catalog_price_history`.
  `assets/js/products.js`, `mags-data.js` and `x4-data.js` are only a
  fallback, used when the API can't be reached or has no products yet.
- Product photos and pricelists uploaded in the Admin Panel are stored in
  the database (`uploaded_files`), not on the server's disk, because the
  host's disk is wiped on every deploy. Replaced pricelists are kept as history.
- Every write request to the API must carry the `X-DubShop-Admin: 1`
  header (the admin pages send it); this blocks cross-site requests.
- Old dealer documents were stored on the server's disk under
  `dealer-backend/storage/documents`; on a host with a temporary disk they
  may already be gone.
