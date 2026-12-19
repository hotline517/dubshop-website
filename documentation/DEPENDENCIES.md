# Dependencies

## Website (public-assets)
None to install. Plain HTML/CSS/JavaScript. Fonts load from Google Fonts (Inter, JetBrains Mono).

## Backend (dealer-backend/package.json) — installed versions
| Package | Version | Use |
|---|---|---|
| express | 4.22.3 | HTTP server |
| pg | 8.23.0 | PostgreSQL (parameterised queries) |
| zod | 4.6.7 | input validation |
| multer | 2.5.0 | file uploads (memory, size-limited) |
| csv-parse | 7.0.2 | CSV reading |
| helmet | 7.2.0 | security headers |
| cors | 2.8.6 | allowed origins |
| cookie-parser | 1.4.7 | session cookie |
| jsonwebtoken | 9.0.3 | session tokens |
| bcryptjs | 2.4.3 | password hashing |
| express-rate-limit | 7.5.1 | login / API rate limits |
| dotenv | 16.6.1 | local env loading |

**No new dependency was added for the price-list system.** The .xlsx reader is a small built-in module (`src/lib/xlsx.js`, uses Node's own zlib) that never runs formulas or macros.

`npm audit --omit=dev` (16 Dec 2026): 1 moderate (`semver` ReDoS, indirect). Fix: `npm audit fix` — not applied (needs approval; low risk, not reachable from user input).
