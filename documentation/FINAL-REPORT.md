# DubShop — Final production readiness report (16 Dec 2026)

Legend: PASS · FAIL · NOT TESTED · NEEDS MANUAL REVIEW. All testing on the local copy + test database. Nothing was deployed, no live price or live database was touched.

## A. Code cleanup — PASS
- 40 front-end JS files + all backend files pass syntax check. No `console.log` debug left (only the server start-up line).
- Every JS file in `assets/js` is used by a page; no broken local links in any page.
- Removed from the website: `spec-preview.html` (temporary design preview; moved to backups, not deleted).
- No large refactor; no functionality removed. 28 unreferenced images left in place (NEEDS MANUAL REVIEW before any deletion).

## B. Skill / dependency research — PASS
No new dependency installed. Excel reading built with Node's own zlib (`src/lib/xlsx.js`). CSV via existing `csv-parse`.

## C. Price List Management (upload/preview/validate/review/approve/history/rollback) — PASS
Admin tab, templates (.xlsx/.csv), current-prices export, 7 statuses, approve selected / all valid / reject / return to editing / discrepancy report, history, rollback with preview. 20/20 API tests + browser test.

## D. Matching rules — PASS
SKU/product ID (or inventory SKU) only. Name-only rows → AMBIGUOUS MATCH. Duplicate SKUs → DUPLICATE RECORD. Description mismatch → NEEDS MANUAL REVIEW.

## E. Pricing safety — PASS
Upload changes nothing (tested). Only approved rows apply, in one transaction, with conflict check. No product deleted; SKU, stock, images untouched. Test DB: 0 price differences after all tests.

## F. FOR PRICE CONFIRMATION label — PASS
Shown on cards/modal until a price is approved; approval sets verified and removes it; rollback restores previous state (tested).

## G. History and rollback — PASS
Old/new price, approver, time, filename, file hash, batch ID recorded. Rollback skips products changed later → manual reconciliation (tested).

## H. Security — PASS (code) / FAIL (live server)
Code: admin-only, CSRF header, size limits, macro/formula protection, CSV injection escaping, parameterised SQL (all tested or verified). **Live server: FAIL — `.env` publicly readable.** Fix prepared, needs IT to apply + rotate secrets.

## I. Customer pages and search — PASS
Home, Mags (474), Tires (329), 4x4, Search, Tire calculator, Dealer portal.

## J. Vehicle fitment — PASS
Vios 2005 → 10 sizes + mags; Corolla 1995 → "No exact match" with suggestions.

## K. Product accuracy (finishes, Type C, Devastator, hidden duplicates) — PASS
Spot checks correct; 5 duplicates hidden (not deleted). 27 4x4 accessories have no photo — NEEDS MANUAL REVIEW (real photos needed).

## L. Responsive — PASS desktop / PASS mobile (375px) / NOT TESTED tablet this session

## M. Test types
Unit PASS (6/6) · Integration PASS (20/20) · Functional PASS (browser) · Regression PASS · Security PASS (code). Live/production, real devices, load tests: NOT TESTED.

## N. Namecheap compatibility / build — PASS
Static site, no build step, relative paths, works under nginx or Apache/cPanel. Upload folder verified byte-identical to source. Live deploy: NOT TESTED (no server access; IT deploys).

## O. IT handover package — PASS
All folders, templates (xlsx + csv), guides, `.env.example` placeholders only. Secret scan: no `.env`, keys or credentials found.

## P. Open items for the owner / IT — NEEDS MANUAL REVIEW
1. Apply nginx block + rotate DB password and JWT secret (critical).
2. Fix Render API (503) and deploy backend.
3. Upload `public-assets/`.
4. Approve real price list through the new tab.
5. Real photos for 27 4x4 accessories; supplier photo request (not sent).
6. `npm audit fix` (1 moderate).
