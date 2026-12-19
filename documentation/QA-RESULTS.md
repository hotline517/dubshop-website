# QA results — 16 Dec 2026 (local test environment only)

Environment: local backend on http://localhost:4100 with **test database `dubshop_test`** (never the live DB). Browser: built-in Chromium pane. Only tests actually executed are marked PASS/FAIL.

## Unit tests — `npm test` — 6/6 PASS
xlsx reading (values, shared strings, formulas flagged not calculated), macro workbook rejected, CSV reading, price parsing (₱/commas/decimals/negative/zero/text), all 7 statuses on a 10-row sample, CSV formula-injection escaping.

## Integration / API / security — `tests/priceImport.api.mjs` — 20/20 PASS
| # | Test | Result |
|---|---|---|
| 1 | Non-admin agent cannot upload (403) | PASS |
| 2 | Not logged in → 401 | PASS |
| 3 | Missing `X-DubShop-Admin` header (CSRF guard) → 403 | PASS |
| 4 | Macro workbook (vbaProject.bin) rejected | PASS |
| 5 | `.xlsm` rejected | PASS |
| 6 | Upload creates pending batch, **no price changed** | PASS |
| 7 | Preview: statuses, website vs proposed price | PASS |
| 8 | Discrepancy report CSV | PASS |
| 9 | Approve without confirm → 400 | PASS |
| 10 | Non-approvable row cannot be approved | PASS |
| 11 | Approve selected: only that row applied; unselected + invalid unchanged; label cleared | PASS |
| 12 | Price history records old/new | PASS |
| 13 | Batch cannot be approved twice (409) | PASS |
| 14 | Import history shows who/when/applied count | PASS |
| 15 | Rollback preview current vs previous | PASS |
| 16 | Rollback needs confirm; restores price and label state | PASS |
| 17 | Price changed after upload → not overwritten (conflict) | PASS |
| 18 | Rollback skips product changed later (manual reconciliation) | PASS |
| 19 | Reject: nothing changes | PASS |
| 20 | Test prices restored | PASS |
After all tests: all 479 mag prices in the test DB compared to the start-of-day backup → **0 differences**.

## Admin UI (browser, functional)
| Check | Result |
|---|---|
| Price List Management tab opens, upload 10-row xlsx → summary badges, 10 rows, 2 selectable | PASS |
| Approve selected (mag-257) → ₱36,400→₱38,000, verified; mag-1 untouched | PASS |
| History row shows uploader/approver/time; Roll back preview → restore; confirm → ₱36,400 | PASS |
| Mobile 375px: no page overflow, tables scroll inside their box | PASS |
| Console errors | none except expected 401 before sign-in |

## Website regression (local copy of the new version)
| Check | Result |
|---|---|
| Home: 17 brand logos, 3 categories, no failed requests | PASS |
| Mags page: 474 of 474 shown (5 hidden duplicates not shown) | PASS |
| Tires page: 329 of 329; "For price confirmation" label on cards | PASS |
| 4x4 page loads (40 cards first page) | PASS |
| Search "17 inch mags": 181 results, label present | PASS |
| Fitment "Toyota Vios 2005": 10 sizes, 10 mag matches | PASS |
| Fitment "Toyota Corolla 1995": "No exact match" shown | PASS |
| Product modal: "₱3,400 SRP · For price confirmation · Ask for stock" | PASS |
| Accuracy: mag-257 Bronze, mag-112 Gloss Bronze, mag-32 Dark Gunmetal, mag-105 Satin Black Graphite Face | PASS |
| CTW-Type C photos: mag-216 gunmetal-silver, mag-217 silver | PASS |
| Devastator mag-110 uses the correct Black Mamba photo | PASS |
| Tire calculator, Dealer portal pages load | PASS |
| All local links/scripts in HTML pages exist (upload folder) | PASS |
| Upload folder byte-identical to source (checksums) | PASS |
| All 40 JS files + backend syntax check | PASS |
| Desktop / mobile layout of price label (earlier session, 10/10 cards) | PASS |
| Tablet (768px) full-site pass this session | NOT TESTED |

## Not run (and why)
- Live site / live database tests — not authorised; live server access is blocked (SSH key not authorised).
- Real-device testing (iPhone/Android hardware) — only emulated viewports.
- Load / performance testing.
- Real supplier price file — none provided; tested with sample files.
