# Build and deploy

## Architecture (unchanged — do not redesign)
- **Website (static)**: silverwind.website, nginx on the Namecheap VPS (server1.silverwind.website). Plain HTML/CSS/JS — **no build step**. What you upload is exactly `public-assets/`.
- **API**: `dealer-backend` on Render (`https://silverwind-website.onrender.com`, set in `assets/js/api-config.js`), Render Postgres database.
- If the API is down the public site still works from the built-in data files (`assets/js/mags-data.js`, `products.js`, `x4-data.js`). The admin panel needs the API.

## A. Backend (Render)
1. Push `source-code/dealer-backend` to the repository Render deploys from (do not push to `main` directly — use a branch + PR).
2. Render settings: Build `npm install`, Start `npm start` (runs `scripts/migrate.js` then the server). Node 20+ (tests use `node --test`; 22 recommended).
3. Environment variables in the Render dashboard only (never in files): see `.env.example`.
4. Before deploying: take a database backup (`database/DB-BACKUP-RESTORE.md`).
5. After deploy, check: `GET /api/health` → 200; log shows migration `0006_price_imports.sql` applied; admin login works; Admin → *Price List Management* tab loads.

## B. Website (Namecheap VPS, nginx)
1. Backup current web root:
   `tar -czf ~/webroot-backup-$(date +%F).tar.gz -C /path/to/webroot .` and download a copy.
2. Upload the **contents** of `public-assets/` into the web root (SFTP/rsync). Overwrite existing files. Suggested:
   `rsync -av --checksum public-assets/ user@server:/path/to/webroot/`
3. **Never upload** `dealer-backend/`, `.env`, `tools/`, `*.md` or this handover folder into the web root.
4. Apply `nginx-dubshop-security.conf` inside the site's `server {}` block, `nginx -t`, `systemctl reload nginx`.
5. Hard-refresh test (see checklist below).

### cPanel / shared-hosting alternative
Same files: File Manager → `public_html` → upload a zip of `public-assets/` contents → Extract. Add the deny rules from the nginx file as `.htaccess` rules if Apache is used:
```
<FilesMatch "^\.|\.(env|sql|md|log|bak)$">
  Require all denied
</FilesMatch>
RedirectMatch 404 ^/(dealer-backend|tools|node_modules)(/|$)
```

## Post-deploy checklist
- `https://silverwind.website/.env` → 403/404 (not 200)
- `https://silverwind.website/dealer-backend/src/server.js` → 403/404
- Home, Mags, Tires, 4x4, Search pages load; no broken images on first screen
- Search "Toyota Vios 2005" shows fitment sizes; "Toyota Corolla 1995" shows "No exact match"
- Mags page shows **474** mags (5 duplicates hidden), price cards show "For price confirmation"
- Admin → Price List Management → download template works

## Rollback
- Website: restore the tarball from step B1.
- Backend: Render → redeploy previous commit. Migration 0006 only **adds** tables/columns; it is safe to leave in place.
