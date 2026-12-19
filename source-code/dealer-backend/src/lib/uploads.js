import crypto from 'crypto';

// File-type checks use the file's own bytes ("magic numbers"), never the
// browser-supplied MIME type or the file extension alone.

export const IMAGE_MAX_BYTES = 8 * 1024 * 1024;      // 8 MB
export const PRICELIST_MAX_BYTES = 20 * 1024 * 1024; // 20 MB

export function sniffImage(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// Pricelists: PDF, Excel (.xlsx) or CSV. The extension must agree with the
// content, so a renamed executable or image is rejected.
export function sniffPricelist(buf, filename) {
  const ext = (filename.split('.').pop() || '').toLowerCase();
  if (ext === 'pdf') return buf.toString('ascii', 0, 5) === '%PDF-' ? 'application/pdf' : null;
  if (ext === 'xlsx') {
    const isZip = buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
    // an .xlsx is a zip that contains the "[Content_Types].xml" entry near the start
    return isZip && buf.subarray(0, Math.min(buf.length, 4096)).includes('[Content_Types].xml') ? XLSX_MIME : null;
  }
  if (ext === 'csv') {
    if (buf.includes(0)) return null; // binary content is not CSV
    const text = buf.toString('utf8');
    if (text.includes('�')) return null; // not valid UTF-8 text
    return text.includes(',') || text.includes('\n') ? 'text/csv' : null;
  }
  return null;
}

export const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// Keep the original name for display/download, but strip path parts and
// control characters so it can never be used to traverse or inject headers.
export function cleanFilename(name) {
  const base = String(name || 'file').split(/[\\/]/).pop();
  return base.replace(/[\u0000-\u001f\u007f"]/g, '').slice(0, 180) || 'file';
}
