// Unit tests for the price-list import (file reading + validation). No database needed.
// Run: npm test   (node --test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { readImportFile, validateRows, parsePrice, csvCell, STATUS, ImportFileError } from '../src/lib/priceImport.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const fx = (f) => fs.readFileSync(path.join(dir, f));
const catalog = [
  { id: 'mag-257', kind: 'mag', data: { brand: 'TSR', model: 'CTWGT', diameter: 16, width: '7', finish: 'Bronze', price: 36400 } },
  { id: 'mag-212', kind: 'mag', data: { brand: 'TSR', model: '1051', diameter: 15, finish: 'Black Machine Face', price: 31200 } },
  { id: 'mag-1', kind: 'mag', data: { brand: 'Black Mamba', model: 'Kenzo', diameter: 16, price: 34400 } },
  { id: 'row-266', kind: 'tire', data: { brand: 'Maxtrek', model: 'Maximus M1', size: '175/65R14', price: 3100 } },
  { id: 'row-267', kind: 'tire', data: { brand: 'Maxtrek', model: 'Maximus M1', size: '175/70R14', price: 3200 } },
  { id: 'row-268', kind: 'tire', data: { brand: 'Maxtrek', model: 'Maximus M1', size: '185/65R14', price: 3200 } },
  { id: 'row-269', kind: 'tire', data: { brand: 'Maxtrek', model: 'Maximus M1', size: '175/55R15', price: 3300 } },
];
const bySku = (res) => Object.fromEntries(res.map(r => [String(r.sku || r.raw['Product Name']).toLowerCase() + ':' + r.rowNumber, r]));

test('xlsx template rows are read as text; formulas are flagged, never calculated', () => {
  const { rows } = readImportFile(fx('sample.xlsx'), 'sample.xlsx');
  assert.equal(rows.length, 10);
  const f = rows.find(r => r.cells.SKU.value === 'row-269');
  assert.equal(f.cells['Regular Price'].formula, true);
});

test('validation statuses', () => {
  const res = validateRows(readImportFile(fx('sample.xlsx'), 'sample.xlsx').rows, catalog);
  const s = (sku) => res.find(r => String(r.sku).toLowerCase() === sku)?.status;
  assert.equal(s('mag-257'), STATUS.CHANGE);                 // 36400 -> 38000
  assert.equal(res.filter(r => String(r.sku).toLowerCase() === 'mag-212').every(r => r.status === STATUS.DUPLICATE), true);
  assert.equal(s('mag-999999'), STATUS.NOT_FOUND);
  assert.equal(res.find(r => !r.sku).status, STATUS.AMBIGUOUS); // name only -> never matched
  assert.equal(s('row-266'), STATUS.INVALID);                // negative
  assert.equal(s('row-267'), STATUS.REVIEW);                 // USD
  assert.equal(s('row-268'), STATUS.REVIEW);                 // brand conflict
  assert.equal(s('row-269'), STATUS.REVIEW);                 // formula
  assert.equal(s('mag-1'), STATUS.CHANGE);                   // "₱35,999.50" parsed
  assert.equal(res.find(r => r.sku === 'mag-1').newPrice, 35999.5);
  assert.deepEqual(res.filter(r => r.approvable).map(r => r.sku).sort(), ['mag-1', 'mag-257']);
});

test('csv: same price is READY FOR APPROVAL; formula-like text is flagged', () => {
  const res = validateRows(readImportFile(fx('sample.csv'), 'sample.csv').rows, catalog);
  assert.equal(res.find(r => r.sku === 'mag-257').status, STATUS.READY);
  assert.equal(res.find(r => r.sku === 'row-266').status, STATUS.CHANGE);
  assert.equal(res.find(r => r.sku.startsWith('=')).status, STATUS.REVIEW);
});

test('rejects macros, wrong types, missing columns, empty files', () => {
  assert.throws(() => readImportFile(fx('with-macro.xlsx'), 'with-macro.xlsx'), /macros/);
  assert.throws(() => readImportFile(fx('sample.xlsx'), 'sample.xlsm'), ImportFileError);
  assert.throws(() => readImportFile(Buffer.from('%PDF-1.4'), 'x.pdf'), ImportFileError);
  assert.throws(() => readImportFile(Buffer.from('SKU,Remarks\nmag-1,x\n'), 'x.csv'), /Required column/);
  assert.throws(() => readImportFile(Buffer.alloc(0), 'x.csv'), /empty/);
  assert.throws(() => readImportFile(Buffer.from('PK\x03\x04garbage'), 'x.xlsx'), ImportFileError);
});

test('price parsing', () => {
  assert.equal(parsePrice('36,400').value, 36400);
  assert.equal(parsePrice('PHP 1,234.5').value, 1234.5);
  assert.ok(parsePrice('0').error);
  assert.ok(parsePrice('-1').error);
  assert.ok(parsePrice('12.345').error);
  assert.ok(parsePrice('abc').error);
  assert.ok(parsePrice('').error);
});

test('csv export neutralises formula injection', () => {
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvCell('+1'), "'+1");
  assert.equal(csvCell('@SUM'), "'@SUM");
  assert.equal(csvCell('mag-257'), 'mag-257');
  assert.equal(csvCell('-5'), "'-5");
});
