import { Router } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { query, withTransaction } from '../lib/db.js';
import { requireAgent, requireAdmin } from '../middleware/requireAgent.js';
import { asyncHandler } from '../lib/asyncHandler.js';

// Website catalog (tires, mags, 4x4) — the single source the public pages
// and the Admin Panel's product tabs read and write.
//   Public : GET  /api/catalog/:kind
//   Admin  : GET/POST/PATCH/DELETE /api/admin/catalog/:kind[/:id]

const KINDS = ['tire', 'mag', 'fourxfour'];
const kindOk = (k) => KINDS.includes(k);

const text = z.string().trim().max(300);
const optText = text.nullable().optional();
const optNum = z.number().finite().nullable().optional();
const price = z.number().finite().nonnegative('Price cannot be negative.').max(99999999.99, 'Price is too large.').nullable();
// Only site paths or http(s) URLs — never javascript: or data: URLs.
const img = z.string().trim().max(500)
  .refine(v => /^(assets\/[\w\-./ ]+|https?:\/\/[^\s"'<>]+)$/i.test(v), 'Photo must be an uploaded image, a site path (assets/...) or an http(s) URL.')
  .nullable();

const itemSchema = z.object({
  brand: optText, model: optText, size: optText, category: optText, finish: optText,
  variant: optText, listedUnder: optText, spec: z.string().trim().max(2000).nullable().optional(),
  vehicle: z.string().trim().max(500).nullable().optional(), inventorySku: optText,
  keywords: z.string().trim().max(500).nullable().optional(),               // admin-maintained search aliases
  fits: z.array(z.string().trim().min(1).max(120)).max(40).optional(),        // verified vehicle list (4x4 data)
  width: z.union([z.number().finite(), text]).nullable().optional(),
  aspect: optNum, diameter: optNum,
  holes: z.array(z.number().int().positive().max(12)).max(6).optional(),
  pcd: z.union([z.number().finite(), text]).nullable().optional(),       // wheel spec fields (mags)
  offset: z.union([z.number().finite(), text]).nullable().optional(),
  cb: z.union([z.number().finite(), text]).nullable().optional(),
  price: price.optional(),
  inStock: z.boolean().optional(),
  hidden: z.boolean().optional(),          // kept in the catalog, not shown to customers
  priceVerified: z.boolean().optional(),   // false/absent = show "For price confirmation"
  img: img.optional(),
}).strict();

const patchSchema = itemSchema.extend({
  expectedUpdatedAt: z.string().optional(),   // optimistic lock: reject if someone else saved first
  confirmClearPrice: z.boolean().optional(),  // blank price must be confirmed, never accidental
}).strict();

const priceOf = (data) => (data && data.price != null ? Number(data.price) : null);

export const catalogPublicRouter = Router();

catalogPublicRouter.get('/:kind', asyncHandler(async (req, res) => {
  const { kind } = req.params;
  if (!kindOk(kind)) return res.status(404).json({ error: 'Unknown catalog.' });
  const { rows } = await query(
    'select id, data from catalog_items where kind = $1 order by sort_order asc, id asc', [kind]);
  res.set('Cache-Control', 'no-store'); // price changes must show up on the next page load
  res.json(rows.map(r => ({ ...r.data, id: r.id })));
}));

export const catalogAdminRouter = Router();
catalogAdminRouter.use(requireAgent, requireAdmin);

catalogAdminRouter.get('/:kind', asyncHandler(async (req, res) => {
  const { kind } = req.params;
  if (!kindOk(kind)) return res.status(404).json({ error: 'Unknown catalog.' });
  const { rows } = await query(
    'select id, data, updated_at from catalog_items where kind = $1 order by sort_order asc, id asc', [kind]);
  res.set('Cache-Control', 'no-store');
  res.json({ items: rows.map(r => ({ ...r.data, id: r.id, updatedAt: r.updated_at })) });
}));

catalogAdminRouter.post('/:kind', asyncHandler(async (req, res) => {
  const { kind } = req.params;
  if (!kindOk(kind)) return res.status(404).json({ error: 'Unknown catalog.' });
  const parsed = itemSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const data = parsed.data;
  if (kind === 'tire' && data.price == null) return res.status(400).json({ error: 'Tires need a price.' });
  if (!data.model) return res.status(400).json({ error: 'Model is required.' });

  const id = `${kind}-${crypto.randomUUID().slice(0, 8)}`; // server-generated — never overwrites an existing item
  const item = await withTransaction(async (c) => {
    const { rows: [order] } = await c.query('select coalesce(max(sort_order), 0) + 1 as n from catalog_items where kind = $1', [kind]);
    const { rows: [row] } = await c.query(
      'insert into catalog_items (id, kind, data, sort_order) values ($1, $2, $3, $4) returning id, data, updated_at',
      [id, kind, JSON.stringify(data), order.n]);
    if (data.price != null) {
      await c.query("insert into catalog_price_history (item_id, kind, old_price, new_price, changed_by, source, status) values ($1,$2,null,$3,$4,'admin-edit','applied')",
        [id, kind, data.price, req.agent.id]);
    }
    return row;
  });
  res.status(201).json({ ok: true, item: { ...item.data, id: item.id, updatedAt: item.updated_at } });
}));

catalogAdminRouter.patch('/:kind/:id', asyncHandler(async (req, res) => {
  const { kind, id } = req.params;
  if (!kindOk(kind)) return res.status(404).json({ error: 'Unknown catalog.' });
  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { expectedUpdatedAt, confirmClearPrice, ...changes } = parsed.data;

  const result = await withTransaction(async (c) => {
    // row lock: two admins saving at once are applied one after the other
    const { rows: [cur] } = await c.query(
      'select data, updated_at from catalog_items where id = $1 and kind = $2 for update', [id, kind]);
    if (!cur) return { status: 404, body: { error: 'Item not found.' } };
    if (expectedUpdatedAt && new Date(expectedUpdatedAt).getTime() !== new Date(cur.updated_at).getTime()) {
      return { status: 409, body: { error: 'Someone else changed this item since you opened it. Reload and try again.' } };
    }
    const oldPrice = priceOf(cur.data);
    if ('price' in changes) {
      if (changes.price == null && kind === 'tire') return { status: 400, body: { error: 'Tires need a price.' } };
      if (changes.price == null && oldPrice != null && !confirmClearPrice) {
        return { status: 400, body: { error: 'Price is blank. Confirm that you want to remove the price.' } };
      }
    }
    const merged = { ...cur.data, ...changes };
    const { rows: [row] } = await c.query(
      'update catalog_items set data = $1, updated_at = now() where id = $2 and kind = $3 returning id, data, updated_at',
      [JSON.stringify(merged), id, kind]);
    const newPrice = priceOf(merged);
    if ('price' in changes && newPrice !== oldPrice) {
      await c.query("insert into catalog_price_history (item_id, kind, old_price, new_price, changed_by, source, status) values ($1,$2,$3,$4,$5,'admin-edit','applied')",
        [id, kind, oldPrice, newPrice, req.agent.id]);
    }
    return { status: 200, body: { ok: true, item: { ...row.data, id: row.id, updatedAt: row.updated_at } } };
  });
  res.status(result.status).json(result.body);
}));

catalogAdminRouter.get('/:kind/:id/price-history', asyncHandler(async (req, res) => {
  const { kind, id } = req.params;
  if (!kindOk(kind)) return res.status(404).json({ error: 'Unknown catalog.' });
  const { rows } = await query(
    `select h.old_price, h.new_price, h.changed_at, a.full_name as changed_by
     from catalog_price_history h left join agents a on a.id = h.changed_by
     where h.kind = $1 and h.item_id = $2 order by h.changed_at desc limit 50`, [kind, id]);
  res.json({ history: rows });
}));

catalogAdminRouter.delete('/:kind/:id', asyncHandler(async (req, res) => {
  const { kind, id } = req.params;
  if (!kindOk(kind)) return res.status(404).json({ error: 'Unknown catalog.' });
  const { rowCount } = await query('delete from catalog_items where id = $1 and kind = $2', [id, kind]);
  if (!rowCount) return res.status(404).json({ error: 'Item not found.' });
  res.json({ ok: true }); // price history rows are kept
}));
