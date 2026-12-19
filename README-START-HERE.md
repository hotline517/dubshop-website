# DubShop — IT Handover (16 Dec 2026)

Read this first. Nothing in this folder contains passwords, keys, database credentials or customer data.

| Folder | What it is |
|---|---|
| `public-assets/` | **The website, ready to upload.** All pages, code, CSS, product photos (2,710 files, ~1.6 GB). Upload the *contents* of this folder into the web root (`public_html` / nginx root). |
| `source-code/dealer-backend/` | Node.js API (admin panel, catalog database, **price-list import**). Deploys to Render — **never** into the public web root. |
| `source-code/tools/` | Python scripts used to build data files (fitment data). Not needed on the server. |
| `database/` | SQL migrations 0001–0006 + backup/restore guide. Migrations run automatically on `npm start`. |
| `deployment/` | `.env.example` (placeholders only), nginx security block, deploy guide. |
| `documentation/` | Install, local run, deploy, price-list guides, QA results, known issues, security notes, final report. |
| `tests/` | Automated tests + sample files. |
| `price-list-template/` | Blank price-list templates (.xlsx and .csv). |
| `backups/` | Copies of the code files as they were before the 16 Dec changes. |

## Order of work for IT
1. **First, close the security hole on the live server**: `.env` and `src/server.js` are currently publicly downloadable from silverwind.website. Apply `deployment/nginx-dubshop-security.conf`, then **rotate** the database password and JWT secret (see `documentation/SECURITY-NOTES.md`).
2. Back up the current live web root (see `deployment/DEPLOY-NAMECHEAP.md`).
3. Deploy the backend (`source-code/dealer-backend`) to Render → migration 0006 runs.
4. Upload `public-assets/` to the web root.
5. Run the post-deploy checks in `deployment/DEPLOY-NAMECHEAP.md`.
