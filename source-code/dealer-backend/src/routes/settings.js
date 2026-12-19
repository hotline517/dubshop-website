import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../lib/db.js';
import { requireAgent, requireAdmin } from '../middleware/requireAgent.js';
import { asyncHandler } from '../lib/asyncHandler.js';

// Editable site text (contact numbers, page titles). Stored in site_settings.
const KEYS = [
  'contact_mobile', 'contact_landline', 'contact_email', 'contact_location', 'hero_subtitle',
  'mags_page_title', 'mags_page_subtitle', 'tire_page_title', 'tire_page_subtitle',
  'x4_page_title', 'x4_page_subtitle',
];

export const settingsRouter = Router();

settingsRouter.get('/', asyncHandler(async (req, res) => {
  const { rows } = await query('select key, value from site_settings where key = any($1)', [KEYS]);
  res.set('Cache-Control', 'no-store');
  res.json(Object.fromEntries(rows.map(r => [r.key, r.value])));
}));

const patchSchema = z.record(z.string(), z.string().trim().max(500, 'Each text field can be at most 500 characters.'))
  .refine(o => Object.keys(o).length > 0, 'Nothing to save.')
  .refine(o => Object.keys(o).every(k => KEYS.includes(k)), 'Unknown setting.');

settingsRouter.patch('/', requireAgent, requireAdmin, asyncHandler(async (req, res) => {
  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  await withTransaction(async (c) => {
    for (const [key, value] of Object.entries(parsed.data)) {
      await c.query(
        `insert into site_settings (key, value, updated_at) values ($1, $2, now())
         on conflict (key) do update set value = excluded.value, updated_at = now()`, [key, value]);
    }
  });
  const { rows } = await query('select key, value from site_settings where key = any($1)', [KEYS]);
  res.json({ ok: true, settings: Object.fromEntries(rows.map(r => [r.key, r.value])) });
}));
