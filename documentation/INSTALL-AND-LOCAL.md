# Install and run locally

Requirements: Node.js 20+ (tested on 26.6), PostgreSQL 14+, a modern browser.

## Backend
```bash
cd source-code/dealer-backend
npm install
cp .env.example .env          # fill in YOUR local values; never commit .env
createdb dubshop_local        # local/test database only
npm start                     # runs migrations, serves on PORT (default 4100)
node scripts/create-agent.js --email=... --name=... --role=admin --password=...   # type in your own terminal; clear shell history after
node scripts/seed-catalog.js  # LOCAL database only — loads products from the static data files
```
Open http://localhost:4100/admin.html when the backend serves the static files, or serve `public-assets/` with any static server; `assets/js/api-config.js` automatically uses the local API on localhost.

**Never run `seed-catalog.js` or reset scripts against the live database.**

## Website only (no backend)
Serve `public-assets/` with any static server, e.g. `python3 -m http.server 5178` inside that folder. Product pages work from the built-in data files.

## Tests
```bash
cd source-code/dealer-backend
npm test                                                   # unit tests (no database needed)
node --env-file=.env.local-test tests/priceImport.api.mjs  # end-to-end, needs a LOCAL test server + test DB
```
The end-to-end test refuses to run against anything except localhost and restores the prices it changes.
`.env.local-test` must define `DATABASE_URL` (test DB), `JWT_SECRET`, `TEST_ADMIN_EMAIL/PASSWORD`, `TEST_AGENT_EMAIL/PASSWORD` for test accounts only.
