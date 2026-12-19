# DubShop — Admin Panel

The Admin Panel (`admin.html`) manages everything on the website:

| Tab | What it does | Where it is saved |
|---|---|---|
| Tires / Mags / 4x4 | Add, edit and delete products, prices and photos | `catalog_items` table (price changes logged in `catalog_price_history`) |
| Site text & contact | Phone numbers, email, page titles | `site_settings` table |
| Pricelists | Upload supplier pricelists (PDF, .xlsx, CSV, up to 20 MB); download any version | `uploaded_files` table — the original file, unchanged |
| Inventory | Stock and price per SKU, CSV import, change history | `inventory_products` and related tables |
| Agents | Staff accounts for the dealer application review portal | `agents` table |

Everything is saved in the PostgreSQL database behind `dealer-backend/`,
so changes show on the website for everyone on the next page load, from
any computer. Nothing is stored in the browser.

## Signing in

Admin accounts are real accounts checked by the server. Create one with:

```bash
cd dealer-backend
npm run create-agent -- --email=you@example.com --password='<choose one>' --name="Your Name" --role=admin
```

There is no default admin account and no shared password.

## Product photos

In a product's Edit window: choose a JPEG, PNG or WebP file (up to 8 MB),
press **Upload photo**, then **Save**. The server checks the file's real
contents, not just its name. **Remove photo** asks for confirmation; the
photo is taken off the website when you save.

## Dealer applications

The public "Become a Dealer" form was removed. Past applications are
still in the database and can be viewed by agents and admins in the
Dealer Application Portal (`dealer-portal/index.html`).
