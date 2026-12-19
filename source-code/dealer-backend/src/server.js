import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import path from 'path';
import { fileURLToPath } from 'url';
import { agentAuthRouter } from './routes/agentAuth.js';
import { adminRouter } from './routes/admin.js';
import { agentsRouter } from './routes/agents.js';
import { chatRouter } from './routes/chat.js';
import { inventoryRouter } from './routes/inventory.js';
import { inventoryPublicRouter } from './routes/inventoryPublic.js';
import { catalogPublicRouter, catalogAdminRouter } from './routes/catalog.js';
import { mediaRouter, imageAdminRouter, pricelistAdminRouter, storageAdminRouter } from './routes/uploads.js';
import { settingsRouter } from './routes/settings.js';
import { priceImportRouter } from './routes/priceImports.js';
import { requireAdminHeader } from './middleware/csrf.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SITE_ROOT = process.env.SITE_ROOT || path.join(__dirname, '../../');

const app = express();
app.set('trust proxy', 1);

app.use(helmet({ contentSecurityPolicy: false }));

// Only our own sites may make logged-in (credentialed) requests.
// Previously any *.onrender.com site was allowed, which let any page hosted
// on Render act as a signed-in admin.
const envOrigins = (process.env.ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean);
const allowedOrigins = new Set([
  ...envOrigins,
  'https://silverwind.website',
  'https://www.silverwind.website',
  'https://silverwind-website.onrender.com',
  'http://localhost:4100',
]);

app.use(cors({
  origin(origin, cb) {
    if (!origin || allowedOrigins.has(origin)) return cb(null, true);
    cb(new Error('Not allowed by CORS'));
  },
  credentials: true,
  allowedHeaders: ['Content-Type', 'X-DubShop-Admin'],
}));

app.use(cookieParser());
app.use(express.json({ limit: '1mb' }));

// API routes
app.get('/api/health', (req, res) => res.json({ ok: true }));

// public (no login)
app.use('/api/inventory/public', inventoryPublicRouter);
app.use('/api/catalog', catalogPublicRouter);
app.use('/api/media', mediaRouter);
app.use('/api/chat', chatRouter);

// every state-changing request below must carry the admin-page header (CSRF guard)
app.use('/api/agent', requireAdminHeader, agentAuthRouter);
app.use('/api/settings', requireAdminHeader, settingsRouter);          // GET public, PATCH admin
app.use('/api/admin/agents', requireAdminHeader, agentsRouter);
app.use('/api/admin/inventory', requireAdminHeader, inventoryRouter);
app.use('/api/admin/catalog', requireAdminHeader, catalogAdminRouter);
app.use('/api/admin/uploads/images', requireAdminHeader, imageAdminRouter);
app.use('/api/admin/pricelists', requireAdminHeader, pricelistAdminRouter);
app.use('/api/admin/price-imports', requireAdminHeader, priceImportRouter);     // price-list import + approval
app.use('/api/admin/storage', requireAdminHeader, storageAdminRouter);
app.use('/api/admin', requireAdminHeader, adminRouter);               // dealer application review (agents)

// unknown API paths are a 404, never the home page
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

// Static site. The backend source, migrations, env files and internal
// folders are never served (they used to be reachable as plain URLs).
const BLOCKED = /^\/(dealer-backend|\.claude|qa-screenshots|node_modules)(\/|$)|\.(md|sql|env|sh)$/i;
app.use((req, res, next) => (BLOCKED.test(req.path) ? res.status(404).send('Not found') : next()));
app.use(express.static(SITE_ROOT, { dotfiles: 'deny', index: 'index.html' }));

// unknown page: real 404 (a 200 with the home page hid broken links)
app.use((req, res) => res.status(404).send('Not found'));

// Error handler — never sends internal error details to the browser
app.use((err, req, res, next) => {
  console.error(err.message);
  if (res.headersSent) return next(err);
  if (err.message === 'Not allowed by CORS') return res.status(403).json({ error: 'Forbidden.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Malformed request.' });
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'File is too large.' });
  if (err.name === 'MulterError') return res.status(400).json({ error: 'There was a problem with the uploaded file.' });
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

const port = process.env.PORT || 4100;
app.listen(port, process.env.BIND_HOST, () => console.log(`dubshop backend listening on :${port}`));
