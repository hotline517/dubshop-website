import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { query, withTransaction } from '../lib/db.js';
import { requireAgent, requireAdmin } from '../middleware/requireAgent.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { IMAGE_MAX_BYTES, PRICELIST_MAX_BYTES, sniffImage, sniffPricelist, sha256, cleanFilename } from '../lib/uploads.js';

// Uploaded files live in Postgres (uploaded_files.data), so they survive
// redeploys of the web service. Nothing is written to the local disk.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRICELIST_LABELS = ['Tires', 'Mags', '4x4', 'Other'];

const imageUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: IMAGE_MAX_BYTES, files: 1 } });
const pricelistUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: PRICELIST_MAX_BYTES, files: 1 } });

const mediaUrl = (req, id) => `${req.protocol}://${req.get('host')}/api/media/${id}`;

// ---------- public: serve product images ----------
export const mediaRouter = Router();

mediaRouter.get('/:id', asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!UUID.test(id)) return res.status(404).end();
  const { rows: [f] } = await query(
    `select mime_type, data, sha256 from uploaded_files
     where id = $1 and purpose = 'product_image' and archived_at is null`, [id]);
  if (!f) return res.status(404).end();
  res.set({
    'Content-Type': f.mime_type,
    'Cache-Control': 'public, max-age=31536000, immutable', // content never changes for an id; replacing = new id
    'ETag': `"${f.sha256}"`,
    'Cross-Origin-Resource-Policy': 'cross-origin', // the static site may live on another domain
  });
  res.send(f.data);
}));

// ---------- admin: product images ----------
export const imageAdminRouter = Router();
imageAdminRouter.use(requireAgent, requireAdmin);

imageAdminRouter.post('/', imageUpload.single('file'), asyncHandler(async (req, res) => {
  const file = req.file;
  if (!file) return res.status(400).json({ error: 'Choose an image file to upload.' });
  if (!file.size) return res.status(400).json({ error: 'That file is empty.' });
  const mime = sniffImage(file.buffer);
  if (!mime) return res.status(400).json({ error: 'That file is not a JPEG, PNG or WebP image.' });

  const hash = sha256(file.buffer);
  // same picture uploaded again: reuse it instead of storing a duplicate
  const { rows: [dup] } = await query(
    `select id from uploaded_files where purpose = 'product_image' and sha256 = $1 and archived_at is null limit 1`, [hash]);
  if (dup) return res.json({ ok: true, id: dup.id, url: mediaUrl(req, dup.id), duplicate: true });

  const { rows: [row] } = await query(
    `insert into uploaded_files (purpose, original_filename, mime_type, size_bytes, sha256, data, uploaded_by)
     values ('product_image', $1, $2, $3, $4, $5, $6) returning id`,
    [cleanFilename(file.originalname), mime, file.size, hash, file.buffer, req.agent.id]);
  res.status(201).json({ ok: true, id: row.id, url: mediaUrl(req, row.id) });
}));

// Removes an uploaded image from the public site (kept in the table, archived).
// Refused while any product still points at it.
imageAdminRouter.delete('/:id', asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!UUID.test(id)) return res.status(404).json({ error: 'Image not found.' });
  const { rows: [used] } = await query(
    `select count(*)::int as n from catalog_items where data->>'img' like '%/api/media/' || $1`, [id]);
  if (used.n > 0) return res.status(409).json({ error: `This image is still used by ${used.n} product(s).` });
  const { rowCount } = await query(
    `update uploaded_files set archived_at = now(), archived_by = $2
     where id = $1 and purpose = 'product_image' and archived_at is null`, [id, req.agent.id]);
  if (!rowCount) return res.status(404).json({ error: 'Image not found.' });
  res.json({ ok: true });
}));

// ---------- admin: pricelists ----------
export const pricelistAdminRouter = Router();
pricelistAdminRouter.use(requireAgent, requireAdmin);

pricelistAdminRouter.get('/', asyncHandler(async (req, res) => {
  const { rows } = await query(
    `select f.id, f.label, f.original_filename, f.mime_type, f.size_bytes, f.uploaded_at, f.archived_at,
            a.full_name as uploaded_by
     from uploaded_files f left join agents a on a.id = f.uploaded_by
     where f.purpose = 'pricelist' order by f.label, f.uploaded_at desc`);
  res.set('Cache-Control', 'no-store');
  res.json({ pricelists: rows });
}));

const labelSchema = z.enum(PRICELIST_LABELS);

pricelistAdminRouter.post('/', pricelistUpload.single('file'), asyncHandler(async (req, res) => {
  const label = labelSchema.safeParse(req.body?.label);
  if (!label.success) return res.status(400).json({ error: `Choose which pricelist this is: ${PRICELIST_LABELS.join(', ')}.` });
  const file = req.file;
  if (!file) return res.status(400).json({ error: 'Choose a pricelist file to upload.' });
  if (!file.size) return res.status(400).json({ error: 'That file is empty.' });
  const name = cleanFilename(file.originalname);
  const mime = sniffPricelist(file.buffer, name);
  if (!mime) return res.status(400).json({ error: 'Pricelists must be a real PDF, Excel (.xlsx) or CSV file.' });

  const row = await withTransaction(async (c) => {
    // the previous current list for this label is kept as history, not deleted
    await c.query(
      `update uploaded_files set archived_at = now(), archived_by = $2
       where purpose = 'pricelist' and label = $1 and archived_at is null`, [label.data, req.agent.id]);
    const { rows: [r] } = await c.query(
      `insert into uploaded_files (purpose, label, original_filename, mime_type, size_bytes, sha256, data, uploaded_by)
       values ('pricelist', $1, $2, $3, $4, $5, $6, $7)
       returning id, label, original_filename, mime_type, size_bytes, uploaded_at`,
      [label.data, name, mime, file.size, sha256(file.buffer), file.buffer, req.agent.id]);
    return r;
  });
  res.status(201).json({ ok: true, pricelist: row });
}));

pricelistAdminRouter.get('/:id/download', asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!UUID.test(id)) return res.status(404).json({ error: 'Pricelist not found.' });
  const { rows: [f] } = await query(
    `select original_filename, mime_type, data from uploaded_files where id = $1 and purpose = 'pricelist'`, [id]);
  if (!f) return res.status(404).json({ error: 'Pricelist not found.' });
  res.set({
    'Content-Type': f.mime_type,
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f.original_filename)}`,
    'Cache-Control': 'no-store',
  });
  res.send(f.data);
}));

pricelistAdminRouter.delete('/:id', asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!UUID.test(id)) return res.status(404).json({ error: 'Pricelist not found.' });
  const { rowCount } = await query(
    `update uploaded_files set archived_at = now(), archived_by = $2
     where id = $1 and purpose = 'pricelist' and archived_at is null`, [id, req.agent.id]);
  if (!rowCount) return res.status(404).json({ error: 'Pricelist not found or already archived.' });
  res.json({ ok: true });
}));

// ---------- admin: storage usage (read-only) ----------
// Lets the Admin Panel show how much of the database plan is used, so
// growth from uploaded photos and pricelists is visible before it is a problem.
export const storageAdminRouter = Router();
storageAdminRouter.use(requireAgent, requireAdmin);

storageAdminRouter.get('/', asyncHandler(async (req, res) => {
  const [{ rows: [db] }, { rows: files }] = await Promise.all([
    query('select pg_database_size(current_database())::bigint as bytes'),
    query(`select purpose, count(*)::int as count, coalesce(sum(size_bytes), 0)::bigint as bytes,
                  count(*) filter (where archived_at is not null)::int as archived
           from uploaded_files group by purpose`),
  ]);
  const limit = Number(process.env.DATABASE_STORAGE_LIMIT_MB || 0) * 1024 * 1024 || null;
  res.set('Cache-Control', 'no-store');
  res.json({
    databaseBytes: Number(db.bytes),
    limitBytes: limit, // set DATABASE_STORAGE_LIMIT_MB to your plan's size to see a percentage
    uploads: Object.fromEntries(files.map(f => [f.purpose, { count: f.count, bytes: Number(f.bytes), archived: f.archived }])),
  });
}));
