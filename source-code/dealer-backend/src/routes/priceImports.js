import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { query, withTransaction } from '../lib/db.js';
import { requireAgent, requireAdmin } from '../middleware/requireAgent.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { sha256, cleanFilename } from '../lib/uploads.js';
import {
  MAX_IMPORT_BYTES, TEMPLATE_COLUMNS, STATUS, ImportFileError,
  readImportFile, validateRows, summarize, toCsv, productLabel,
} from '../lib/priceImport.js';

// PRICE LIST MANAGEMENT (admin only)
// Upload -> automatic validation -> preview -> explicit approval -> apply.
// Uploading never changes a price. Approval applies only the chosen rows, in
// one database transaction, and records who/when/which file for every change.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_IMPORT_BYTES, files: 1 } });

export const priceImportRouter = Router();
priceImportRouter.use(requireAgent, requireAdmin);

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const dl = (res, name, type) => res.set({ 'Content-Type': type, 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' });

// ---- templates / export ----
priceImportRouter.get('/template.csv', (req, res) => {
  dl(res, 'dubshop-price-list-template.csv', 'text/csv; charset=utf-8')
    .send(toCsv([TEMPLATE_COLUMNS, ['mag-257', 'CTWGT', 'TSR CTWGT', 'TSR', 'CTWGT', '16', '7', 'Bronze', '36400', '', 'PHP', '', 'Example row — replace with your own']]));
});

// Current catalog, pre-filled in the template layout: edit Regular Price and upload back.
priceImportRouter.get('/current-prices.csv', asyncHandler(async (req, res) => {
  const { rows } = await query('select id, kind, data from catalog_items order by kind, sort_order, id');
  const out = [TEMPLATE_COLUMNS];
  for (const r of rows) {
    const d = r.data || {};
    out.push([r.id, d.inventorySku || '', productLabel(r.kind, d), d.brand || '', d.model || '',
      r.kind === 'tire' ? (d.size || '') : (d.diameter ?? ''), r.kind === 'mag' ? (d.width ?? '') : '',
      d.finish || '', d.price ?? '', '', 'PHP', '', d.priceVerified ? 'verified' : 'for price confirmation']);
  }
  dl(res, `dubshop-current-prices-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv; charset=utf-8').send(toCsv(out));
}));

// ---- history ----
priceImportRouter.get('/', asyncHandler(async (req, res) => {
  const { rows } = await query(
    `select b.id, b.source_filename, b.status, b.row_count, b.summary, b.uploaded_at, b.decided_at, b.rolled_back_at,
            u.full_name as uploaded_by, d.full_name as decided_by, rb.full_name as rolled_back_by,
            (select count(*)::int from price_import_rows r where r.batch_id = b.id and r.applied_at is not null) as applied_count
     from price_import_batches b
     left join agents u on u.id = b.uploaded_by left join agents d on d.id = b.decided_by left join agents rb on rb.id = b.rolled_back_by
     order by b.uploaded_at desc limit 100`);
  res.json({ batches: rows });
}));

// ---- step 1+2: upload and validate (no price changes) ----
priceImportRouter.post('/', upload.single('file'), asyncHandler(async (req, res) => {
  const file = req.file;
  if (!file) return res.status(400).json({ error: 'Choose an Excel (.xlsx) or CSV file.' });
  const name = cleanFilename(file.originalname);
  let parsed;
  try { parsed = readImportFile(file.buffer, name); }
  catch (e) { if (e instanceof ImportFileError) return res.status(400).json({ error: e.message }); throw e; }

  const { rows: catalog } = await query('select id, kind, data from catalog_items');
  const results = validateRows(parsed.rows, catalog);
  const summary = summarize(results);
  const hash = sha256(file.buffer);
  const mime = name.toLowerCase().endsWith('.xlsx') ? XLSX_MIME : 'text/csv';

  const batchId = await withTransaction(async (c) => {
    const { rows: [f] } = await c.query(
      `insert into uploaded_files (purpose, original_filename, mime_type, size_bytes, sha256, data, label, uploaded_by)
       values ('pricelist', $1, $2, $3, $4, $5, 'Price import', $6) returning id`,
      [name, mime, file.size, hash, file.buffer, req.agent.id]);
    const { rows: [b] } = await c.query(
      `insert into price_import_batches (source_filename, file_id, file_sha256, row_count, summary, uploaded_by)
       values ($1, $2, $3, $4, $5, $6) returning id`,
      [name, f.id, hash, results.length, JSON.stringify(summary), req.agent.id]);
    for (const r of results) {
      await c.query(
        `insert into price_import_rows (batch_id, row_number, raw, sku, kind, item_id, product_label, old_price, new_price,
           old_price_verified, status, message, approvable)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [b.id, r.rowNumber, JSON.stringify(r.raw), r.sku, r.kind, r.itemId, r.label, r.oldPrice, r.newPrice,
         r.oldVerified, r.status, r.message, r.approvable]);
    }
    return b.id;
  });
  res.status(201).json({ ok: true, id: batchId, rowCount: results.length, summary });
}));

const loadBatch = async (id) => {
  if (!UUID.test(id)) return null;
  const { rows: [b] } = await query('select * from price_import_batches where id = $1', [id]);
  return b || null;
};

// ---- step 3: preview ----
priceImportRouter.get('/:id', asyncHandler(async (req, res) => {
  const b = await loadBatch(req.params.id);
  if (!b) return res.status(404).json({ error: 'Import not found.' });
  const { rows } = await query(
    `select r.*, (select (data->>'price')::numeric from catalog_items i where i.id = r.item_id and i.kind = r.kind) as current_price
     from price_import_rows r where batch_id = $1 order by row_number`, [b.id]);
  res.json({ batch: b, rows });
}));

// ---- discrepancy report ----
priceImportRouter.get('/:id/report.csv', asyncHandler(async (req, res) => {
  const b = await loadBatch(req.params.id);
  if (!b) return res.status(404).json({ error: 'Import not found.' });
  const { rows } = await query('select * from price_import_rows where batch_id = $1 order by row_number', [b.id]);
  const out = [['Row', 'SKU', 'Product', 'Website price', 'Proposed price', 'Difference', '% difference', 'Status', 'Decision', 'Message']];
  for (const r of rows) {
    const o = r.old_price == null ? null : Number(r.old_price), n = r.new_price == null ? null : Number(r.new_price);
    out.push([r.row_number, r.sku, r.product_label, o ?? '', n ?? '', o != null && n != null ? n - o : '',
      o && n != null ? ((n - o) / o * 100).toFixed(1) : '', r.status, r.decision || '', r.message]);
  }
  dl(res, `price-import-${b.id.slice(0, 8)}-report.csv`, 'text/csv; charset=utf-8').send(toCsv(out));
}));

// ---- step 4+5: approve (selected or all valid) -> apply in one transaction ----
const approveSchema = z.object({
  rowIds: z.array(z.number().int().positive()).max(5000).optional(),
  allValid: z.boolean().optional(),
  confirm: z.literal(true),
}).strict();

priceImportRouter.post('/:id/approve', asyncHandler(async (req, res) => {
  const parsed = approveSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Confirm the approval (confirm: true) and choose rows or "all valid".' });
  const { rowIds, allValid } = parsed.data;
  if (!allValid && !rowIds?.length) return res.status(400).json({ error: 'No rows selected.' });

  const result = await withTransaction(async (c) => {
    const { rows: [b] } = await c.query('select * from price_import_batches where id = $1 for update', [req.params.id]);
    if (!b) return { status: 404, body: { error: 'Import not found.' } };
    if (b.status !== 'pending_review') return { status: 409, body: { error: `This import is already ${b.status.replace(/_/g, ' ')}.` } };
    const { rows: all } = await c.query('select * from price_import_rows where batch_id = $1 order by row_number for update', [b.id]);
    const chosen = all.filter(r => r.approvable && (allValid || rowIds.includes(Number(r.id))));
    const notApprovable = rowIds ? rowIds.filter(id => !all.some(r => Number(r.id) === id && r.approvable)) : [];
    if (notApprovable.length) return { status: 400, body: { error: `Rows not approvable: ${notApprovable.join(', ')}.` } };
    if (!chosen.length) return { status: 400, body: { error: 'No valid rows to approve.' } };

    let applied = 0, conflicts = 0;
    for (const r of chosen) {
      const { rows: [item] } = await c.query('select data from catalog_items where id = $1 and kind = $2 for update', [r.item_id, r.kind]);
      const cur = item?.data?.price == null || item?.data?.price === '' ? null : Number(item.data.price);
      const expected = r.old_price == null ? null : Number(r.old_price);
      if (!item || cur !== expected) { // price changed since the file was checked -> never overwrite blindly
        await c.query(`update price_import_rows set decision = 'conflict', message = coalesce(message,'') || ' Not applied: the website price changed after upload (now ' || $2 || '). Upload a new file.' where id = $1`,
          [r.id, cur == null ? 'none' : String(cur)]);
        conflicts++; continue;
      }
      const merged = { ...item.data, price: Number(r.new_price), priceVerified: true };
      await c.query('update catalog_items set data = $1, updated_at = now() where id = $2 and kind = $3', [JSON.stringify(merged), r.item_id, r.kind]);
      await c.query(`insert into catalog_price_history (item_id, kind, old_price, new_price, changed_by, import_batch_id, sku, source, status)
                     values ($1,$2,$3,$4,$5,$6,$7,'import','applied')`,
        [r.item_id, r.kind, r.old_price, r.new_price, req.agent.id, b.id, r.sku]);
      await c.query(`update price_import_rows set decision = 'approved', applied_at = now() where id = $1`, [r.id]);
      applied++;
    }
    await c.query(`update price_import_rows set decision = 'rejected' where batch_id = $1 and decision is null`, [b.id]);
    const status = applied && applied === all.length ? 'approved' : applied ? 'partially_approved' : 'rejected';
    await c.query('update price_import_batches set status = $2, decided_by = $3, decided_at = now() where id = $1', [b.id, status, req.agent.id]);
    return { status: 200, body: { ok: true, applied, conflicts, notApplied: all.length - applied, batchStatus: status } };
  });
  res.status(result.status).json(result.body);
}));

priceImportRouter.post('/:id/reject', asyncHandler(async (req, res) => {
  if (req.body?.confirm !== true) return res.status(400).json({ error: 'Confirm the rejection.' });
  const { rowCount } = await query(
    `update price_import_batches set status = 'rejected', decided_by = $2, decided_at = now()
     where id = $1 and status = 'pending_review'`, [UUID.test(req.params.id) ? req.params.id : null, req.agent.id]);
  if (!rowCount) return res.status(409).json({ error: 'Only an import waiting for review can be rejected.' });
  await query(`update price_import_rows set decision = 'rejected' where batch_id = $1 and decision is null`, [req.params.id]);
  res.json({ ok: true }); // no price was touched
}));

// ---- rollback: preview, then explicit confirmation ----
async function rollbackPlan(c, batchId) {
  const { rows } = await c.query(
    `select r.*, i.data as item_data,
            exists (select 1 from catalog_price_history h where h.kind = r.kind and h.item_id = r.item_id
                    and h.changed_at > r.applied_at and (h.import_batch_id is distinct from r.batch_id)) as changed_later
     from price_import_rows r left join catalog_items i on i.id = r.item_id and i.kind = r.kind
     where r.batch_id = $1 and r.applied_at is not null and r.rolled_back_at is null order by r.row_number`, [batchId]);
  return rows.map(r => {
    const cur = r.item_data?.price == null ? null : Number(r.item_data.price);
    const safe = !!r.item_data && !r.changed_later && cur === Number(r.new_price);
    return { id: Number(r.id), sku: r.sku, kind: r.kind, itemId: r.item_id, product: r.product_label,
      currentPrice: cur, restoresTo: r.old_price == null ? null : Number(r.old_price), oldVerified: r.old_price_verified,
      action: safe ? 'restore' : 'manual reconciliation',
      reason: safe ? '' : (!r.item_data ? 'product no longer exists' : 'price changed after this import — restore by hand if still wanted') };
  });
}

priceImportRouter.get('/:id/rollback-preview', asyncHandler(async (req, res) => {
  const b = await loadBatch(req.params.id);
  if (!b) return res.status(404).json({ error: 'Import not found.' });
  const plan = await withTransaction((c) => rollbackPlan(c, b.id));
  res.json({ batch: b, plan });
}));

priceImportRouter.post('/:id/rollback', asyncHandler(async (req, res) => {
  if (req.body?.confirm !== true) return res.status(400).json({ error: 'Confirm the rollback after reviewing the affected products.' });
  const result = await withTransaction(async (c) => {
    const { rows: [b] } = await c.query('select * from price_import_batches where id = $1 for update', [UUID.test(req.params.id) ? req.params.id : null]);
    if (!b) return { status: 404, body: { error: 'Import not found.' } };
    if (!['approved', 'partially_approved', 'partially_rolled_back'].includes(b.status)) return { status: 409, body: { error: 'Only an approved import can be rolled back.' } };
    const plan = await rollbackPlan(c, b.id);
    let restored = 0, manual = 0;
    for (const p of plan) {
      if (p.action !== 'restore') {
        await c.query('update price_import_rows set rollback_note = $2 where id = $1', [p.id, `Needs manual reconciliation: ${p.reason}`]);
        manual++; continue;
      }
      const { rows: [item] } = await c.query('select data from catalog_items where id = $1 and kind = $2 for update', [p.itemId, p.kind]);
      const merged = { ...item.data, price: p.restoresTo };
      if (p.oldVerified) merged.priceVerified = true; else delete merged.priceVerified;
      await c.query('update catalog_items set data = $1, updated_at = now() where id = $2 and kind = $3', [JSON.stringify(merged), p.itemId, p.kind]);
      await c.query(`insert into catalog_price_history (item_id, kind, old_price, new_price, changed_by, import_batch_id, sku, source, status)
                     values ($1,$2,$3,$4,$5,$6,$7,'import-rollback','rolled-back')`,
        [p.itemId, p.kind, p.currentPrice, p.restoresTo, req.agent.id, b.id, p.sku]);
      await c.query('update price_import_rows set rolled_back_at = now(), rollback_note = $2 where id = $1', [p.id, 'Restored']);
      restored++;
    }
    const status = manual ? 'partially_rolled_back' : 'rolled_back';
    await c.query('update price_import_batches set status = $2, rolled_back_by = $3, rolled_back_at = now() where id = $1', [b.id, status, req.agent.id]);
    return { status: 200, body: { ok: true, restored, manual, batchStatus: status } };
  });
  res.status(result.status).json(result.body);
}));

export { STATUS };
