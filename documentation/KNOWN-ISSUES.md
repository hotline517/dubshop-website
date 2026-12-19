# Known issues (16 Dec 2026)

| # | Issue | Severity | Action |
|---|---|---|---|
| 1 | **Live server exposes `/dealer-backend/.env` and `src/server.js` publicly (HTTP 200).** | CRITICAL | Apply `deployment/nginx-dubshop-security.conf`, remove `dealer-backend/` from the web root, then rotate DB password + JWT secret. |
| 2 | Live site runs an **older version** (no search page, 134 duplicate mag IDs, older finishes). | High | Deploy `public-assets/`. |
| 3 | Live API on Render returned 503; site falls back to static data. Admin panel needs the API. | High | Check Render service / plan, redeploy backend. |
| 4 | 27 4x4 accessory products (`x4-500`…) point to photos that do not exist (`assets/images/4x4/Accessories/x4-5xx-1.jpg`). Pre-existing. | Medium | Supply real photos; placeholders were **not** added by rule. |
| 5 | 28 image files are not referenced by any product (4.8 MB). | Low | Left in place (not deleted). |
| 6 | All prices still show "For price confirmation" until an admin approves a price list. | By design | Use Price List Management. |
| 7 | 5 duplicate mags (mag-471, 473–476) are **hidden**, not deleted. | By design | — |
| 8 | Supplier photo request list prepared, **not sent**. | — | Owner decides. |
| 9 | `npm audit`: 1 moderate (semver, indirect). | Low | `npm audit fix` after approval. |
| 10 | Live product pop-up says "On Stock" (old version). Fixed in new version ("Ask for stock"). | Medium | Fixed by deploy. |
| 11 | Promotional Price column is not used (no promo field on site). | Info | Future feature. |
