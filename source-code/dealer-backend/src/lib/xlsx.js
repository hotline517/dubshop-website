import zlib from 'zlib';

// Minimal, read-only .xlsx reader for price-list imports (no dependency).
// - Reads only the first worksheet's cell VALUES as text.
// - Formulas are never calculated: a formula cell is returned with formula=true
//   so the importer can flag it for manual review.
// - Macro content (vbaProject.bin) makes the file invalid; nothing is executed.
// - Size limits guard against "zip bombs".

const MAX_ENTRIES = 2000;
const MAX_ENTRY_BYTES = 30 * 1024 * 1024;
const MAX_TOTAL_BYTES = 60 * 1024 * 1024;

export class XlsxError extends Error {}

function readZip(buf) {
  // End of central directory: search the last 64 KB for its signature
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new XlsxError('The file is not a valid Excel (.xlsx) file.');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  if (count > MAX_ENTRIES) throw new XlsxError('The Excel file has too many parts.');
  const entries = new Map();
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new XlsxError('The Excel file is damaged.');
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nlen);
    p += 46 + nlen + xlen + clen;
    if (usize > MAX_ENTRY_BYTES) throw new XlsxError('The Excel file is too large to read.');
    total += usize;
    if (total > MAX_TOTAL_BYTES) throw new XlsxError('The Excel file is too large to read.');
    entries.set(name, { method, csize, usize, local });
  }
  return {
    names: () => [...entries.keys()],
    get(name) {
      const e = entries.get(name);
      if (!e) return null;
      if (e.local + 30 > buf.length || buf.readUInt32LE(e.local) !== 0x04034b50) throw new XlsxError('The Excel file is damaged.');
      const start = e.local + 30 + buf.readUInt16LE(e.local + 26) + buf.readUInt16LE(e.local + 28);
      const data = buf.subarray(start, start + e.csize);
      if (e.method === 0) return data.toString('utf8');
      if (e.method === 8) return zlib.inflateRawSync(data, { maxOutputLength: MAX_ENTRY_BYTES }).toString('utf8');
      throw new XlsxError('The Excel file uses an unsupported compression.');
    },
  };
}

const unxml = (s) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&amp;/g, '&');

const textOf = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => unxml(m[1])).join('');

const colIndex = (ref) => {
  const letters = /^[A-Z]+/.exec(ref)?.[0] || 'A';
  let n = 0; for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

/** Returns { rows: [[{ value, formula }]] } for the first worksheet. */
export function readXlsx(buf) {
  const zip = readZip(buf);
  const names = zip.names();
  if (names.some(n => /vbaProject\.bin$/i.test(n) || /\.(bin|exe|dll|js|vbs)$/i.test(n) && !/printerSettings/i.test(n))) {
    throw new XlsxError('The file contains macros or embedded programs. Save it as a normal Excel workbook (.xlsx) and upload again.');
  }
  const shared = [];
  const sst = zip.get('xl/sharedStrings.xml');
  if (sst) for (const m of sst.matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(textOf(m[1]));

  // first sheet in workbook order
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const wb = zip.get('xl/workbook.xml'), rels = zip.get('xl/_rels/workbook.xml.rels');
  const first = wb && /<sheet\b[^>]*\br:id="([^"]+)"/.exec(wb);
  if (first && rels) {
    const rel = new RegExp(`<Relationship\\b[^>]*\\bId="${first[1]}"[^>]*\\bTarget="([^"]+)"`).exec(rels)
             || new RegExp(`<Relationship\\b[^>]*\\bTarget="([^"]+)"[^>]*\\bId="${first[1]}"`).exec(rels);
    if (rel) sheetPath = rel[1].startsWith('/') ? rel[1].slice(1) : 'xl/' + rel[1].replace(/^\.\//, '');
  }
  const sheet = zip.get(sheetPath);
  if (!sheet) throw new XlsxError('The Excel file has no worksheet.');

  const rows = [];
  for (const rm of sheet.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const rn = /\br="(\d+)"/.exec(rm[1])?.[1];
    const r = rn ? +rn - 1 : rows.length;
    rm[2] = rm[2] || '';
    const cells = [];
    for (const cm of rm[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1], body = cm[2] || '';
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
      const type = /\bt="([^"]+)"/.exec(attrs)?.[1] || 'n';
      const formula = /<f\b/.test(body);
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let value = '';
      if (type === 's') value = shared[+v] ?? '';
      else if (type === 'inlineStr') value = textOf(body);
      else if (v != null) value = unxml(v);
      cells[ref ? colIndex(ref) : cells.length] = { value: String(value), formula };
    }
    rows[r] = Array.from(cells, c => c || { value: '', formula: false });
  }
  return { rows: Array.from(rows, r => r || []) };
}
