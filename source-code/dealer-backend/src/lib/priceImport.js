import { parse as parseCsv } from 'csv-parse/sync';
import { readXlsx, XlsxError } from './xlsx.js';

// Price-list import: read a CSV/XLSX file and check every row against the
// catalog. Nothing here writes to the database — it only produces a preview.
// Matching is by product ID / SKU only; names never pick a product.

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 5000;

export const STATUS = {
  READY: 'READY FOR APPROVAL',
  CHANGE: 'PRICE CHANGE DETECTED',
  NOT_FOUND: 'SKU NOT FOUND',
  DUPLICATE: 'DUPLICATE RECORD',
  INVALID: 'INVALID PRICE',
  AMBIGUOUS: 'AMBIGUOUS MATCH',
  REVIEW: 'NEEDS MANUAL REVIEW',
};
export const APPROVABLE = new Set([STATUS.READY, STATUS.CHANGE]);

// Template columns (in order). Required ones are marked.
export const TEMPLATE_COLUMNS = [
  'SKU', 'Product Code', 'Product Name', 'Brand', 'Model', 'Rim Size', 'Rim Width',
  'Finish / Color', 'Regular Price', 'Promotional Price', 'Currency', 'Effective Date', 'Remarks',
];
export const REQUIRED_COLUMNS = ['SKU', 'Regular Price', 'Currency'];

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const KEY_OF = Object.fromEntries(TEMPLATE_COLUMNS.map(c => [norm(c), c]));
Object.assign(KEY_OF, { finish: 'Finish / Color', color: 'Finish / Color', finishcolour: 'Finish / Color', price: 'Regular Price', productid: 'SKU' });

export class ImportFileError extends Error {}

/** File bytes -> { columns, rows: [{ rowNumber, cells: { Column: { value, formula } } }] } */
export function readImportFile(buf, filename) {
  const ext = String(filename || '').split('.').pop().toLowerCase();
  if (!buf?.length) throw new ImportFileError('The file is empty.');
  if (buf.length > MAX_IMPORT_BYTES) throw new ImportFileError('The file is larger than 5 MB.');
  let grid;
  if (ext === 'xlsx') {
    if (!(buf[0] === 0x50 && buf[1] === 0x4b)) throw new ImportFileError('The file is not a valid Excel (.xlsx) file.');
    try { grid = readXlsx(buf).rows.map(r => r.map(c => ({ value: c.value, formula: c.formula }))); }
    catch (e) { throw new ImportFileError(e instanceof XlsxError ? e.message : 'The Excel file could not be read.'); }
  } else if (ext === 'csv') {
    if (buf.includes(0)) throw new ImportFileError('The file is not a text CSV file.');
    let records;
    try { records = parseCsv(buf, { bom: true, relax_column_count: true, skip_empty_lines: false }); }
    catch { throw new ImportFileError('The CSV file could not be read. Check quotes and commas.'); }
    // CSV has no formulas; a cell starting with "=" is treated as text and flagged like one.
    grid = records.map(r => r.map(v => ({ value: String(v), formula: /^=/.test(String(v).trim()) })));
  } else {
    throw new ImportFileError('Upload an Excel (.xlsx) or CSV (.csv) file. Macro-enabled files (.xlsm) are not accepted.');
  }
  const headerIdx = grid.findIndex(r => r.some(c => KEY_OF[norm(c.value)] === 'SKU'));
  if (headerIdx < 0) throw new ImportFileError('The header row was not found. Use the DubShop template (first row: SKU, Product Code, …).');
  const header = grid[headerIdx].map(c => KEY_OF[norm(c.value)] || null);
  const missing = REQUIRED_COLUMNS.filter(c => !header.includes(c));
  if (missing.length) throw new ImportFileError(`Required column missing: ${missing.join(', ')}.`);
  const rows = [];
  for (let i = headerIdx + 1; i < grid.length; i++) {
    const cells = {};
    header.forEach((col, j) => { if (col) cells[col] = grid[i][j] || { value: '', formula: false }; });
    if (Object.values(cells).every(c => !String(c.value).trim())) continue; // blank line
    rows.push({ rowNumber: i + 1, cells });
    if (rows.length > MAX_IMPORT_ROWS) throw new ImportFileError(`The file has more than ${MAX_IMPORT_ROWS} rows. Split it into smaller files.`);
  }
  if (!rows.length) throw new ImportFileError('The file has no product rows under the header.');
  return { columns: header.filter(Boolean), rows };
}

/** "₱1,234.50" -> 1234.5 ; returns { value } or { error } */
export function parsePrice(text) {
  const t = String(text ?? '').trim();
  if (!t) return { error: 'Regular Price is empty.' };
  const cleaned = t.replace(/^(php|₱)\s*/i, '').replace(/\s*(php)$/i, '').replace(/,/g, '').trim();
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return { error: `"${t}" is not a number.` };
  const n = Number(cleaned);
  if (n < 0) return { error: 'Price is negative.' };
  if (n === 0) return { error: 'Price is zero.' };
  if (n > 99999999.99) return { error: 'Price is too large.' };
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return { error: 'Price has more than 2 decimals.' };
  return { value: Math.round(n * 100) / 100 };
}

const sizeOf = (kind, d) => kind === 'tire' ? String(d.size || '') : (d.diameter != null ? String(d.diameter) : '');
export const productLabel = (kind, d) =>
  [d.brand, d.model, kind === 'tire' ? d.size : (d.diameter ? `${d.diameter}"${d.width ? ' x ' + d.width : ''}` : ''), d.finish].filter(Boolean).join(' · ');

/**
 * Check parsed rows against the catalog.
 * catalog: [{ id, kind, data }]
 * returns rows with { status, message, approvable, itemId, kind, oldPrice, newPrice, ... }
 */
export function validateRows(rows, catalog) {
  const byId = new Map(), bySku = new Map();
  for (const it of catalog) {
    byId.set(norm(it.id), it);
    const s = norm(it.data?.inventorySku);
    if (s) bySku.set(s, (bySku.get(s) || []).concat(it));
  }
  const seen = new Map();
  for (const r of rows) { const k = norm(r.cells.SKU?.value); if (k) seen.set(k, (seen.get(k) || 0) + 1); }

  return rows.map(r => {
    const val = (c) => String(r.cells[c]?.value ?? '').trim();
    const raw = Object.fromEntries(Object.entries(r.cells).map(([k, c]) => [k, String(c.value ?? '')]));
    const out = { rowNumber: r.rowNumber, raw, sku: val('SKU') || null, kind: null, itemId: null, label: null,
      oldPrice: null, newPrice: null, oldVerified: null, notes: [] };
    const done = (status, message) => ({ ...out, status, message: [message, ...out.notes].filter(Boolean).join(' '), approvable: APPROVABLE.has(status) });

    const formulaCols = Object.entries(r.cells).filter(([, c]) => c.formula).map(([k]) => k);
    if (formulaCols.length) return done(STATUS.REVIEW, `Formula in ${formulaCols.join(', ')} — formulas are never calculated. Type the value instead.`);

    const skuKey = norm(out.sku);
    if (!skuKey) {
      const named = ['Product Name', 'Brand', 'Model'].some(c => val(c));
      return named ? done(STATUS.AMBIGUOUS, 'No SKU. Products are never matched by name — add the SKU (DubShop product ID).')
                   : done(STATUS.REVIEW, 'No SKU.');
    }
    if (seen.get(skuKey) > 1) return done(STATUS.DUPLICATE, `SKU ${out.sku} appears ${seen.get(skuKey)} times in this file.`);

    const idHit = byId.get(skuKey), skuHits = bySku.get(skuKey) || [];
    const candidates = [...new Set([idHit, ...skuHits].filter(Boolean))];
    if (!candidates.length) return done(STATUS.NOT_FOUND, `No product has SKU/ID "${out.sku}".`);
    if (candidates.length > 1) return done(STATUS.AMBIGUOUS, `SKU "${out.sku}" matches ${candidates.length} products: ${candidates.map(c => c.id).join(', ')}.`);
    const item = candidates[0], d = item.data || {};
    Object.assign(out, { kind: item.kind, itemId: item.id, label: productLabel(item.kind, d),
      oldPrice: d.price == null || d.price === '' ? null : Number(d.price), oldVerified: d.priceVerified === true });

    const p = parsePrice(val('Regular Price'));
    if (p.error) return done(STATUS.INVALID, p.error);
    out.newPrice = p.value;

    const cur = val('Currency').toUpperCase();
    if (!cur) return done(STATUS.REVIEW, 'Currency is empty (expected PHP).');
    if (cur !== 'PHP') return done(STATUS.REVIEW, `Currency "${val('Currency')}" is not PHP.`);

    // the file's description must agree with the matched product (catches a wrong SKU)
    const conflicts = [];
    if (val('Brand') && norm(val('Brand')) !== norm(d.brand)) conflicts.push(`brand "${val('Brand')}" vs "${d.brand}"`);
    if (val('Model') && !norm(d.model).includes(norm(val('Model'))) && !norm(val('Model')).includes(norm(d.model))) conflicts.push(`model "${val('Model')}" vs "${d.model}"`);
    const rim = val('Rim Size').replace(/["”]|inch(es)?/gi, '').trim();
    if (rim && norm(rim) !== norm(sizeOf(item.kind, d))) conflicts.push(`size "${val('Rim Size')}" vs "${sizeOf(item.kind, d)}"`);
    if (val('Rim Width') && item.kind === 'mag' && d.width && !String(d.width).split('/').map(norm).includes(norm(val('Rim Width')))) conflicts.push(`width "${val('Rim Width')}" vs "${d.width}"`);
    if (val('Finish / Color') && d.finish && norm(val('Finish / Color')) !== norm(d.finish)) conflicts.push(`finish "${val('Finish / Color')}" vs "${d.finish}"`);
    if (conflicts.length) return done(STATUS.REVIEW, `File does not match product ${item.id}: ${conflicts.join('; ')}.`);

    if (val('Promotional Price')) out.notes.push('Promotional Price ignored: the website has no promotional-price field.');
    if (val('Effective Date')) out.notes.push(`Effective Date ${val('Effective Date')} recorded only — prices change when approved.`);
    if (d.hidden === true) out.notes.push('Product is hidden from the shop.');

    if (out.oldPrice === out.newPrice) return done(STATUS.READY, 'Same as the website price. Approving marks the price as verified.');
    const diff = out.oldPrice == null ? null : out.newPrice - out.oldPrice;
    const pct = out.oldPrice ? diff / out.oldPrice * 100 : null;
    const msg = out.oldPrice == null ? 'Adds a price (currently "Contact for price").'
      : `${diff > 0 ? '+' : ''}${diff.toLocaleString('en-PH')} (${pct > 0 ? '+' : ''}${pct.toFixed(1)}%).` + (Math.abs(pct) > 50 ? ' Large change — check carefully.' : '');
    return done(STATUS.CHANGE, msg);
  });
}

export function summarize(results) {
  const s = {};
  for (const r of results) s[r.status] = (s[r.status] || 0) + 1;
  return s;
}

// CSV writing for reports/exports. Cells that start with = + - @ (or a tab/CR)
// get a leading apostrophe so spreadsheet apps never run them as formulas.
export function csvCell(v) {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export const toCsv = (rows) => '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
