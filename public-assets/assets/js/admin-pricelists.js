/* admin-pricelists.js — "Pricelists" tab.
   Uploads the original supplier file to the backend (stored in the
   database), lists current + previous versions, and downloads them.
   Relies on adminApi / adminUpload / escHtml from admin.js. */
(() => {
  const $ = (id) => document.getElementById(id);
  const MAX = 20 * 1024 * 1024;
  const ALLOWED = ['pdf', 'xlsx', 'csv'];
  const size = (b) => b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`;
  const when = (d) => new Date(d).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' });

  function status(msg, ok) {
    const el = $('pl-status');
    el.textContent = msg;
    el.style.color = ok ? '#15803D' : '';
  }

  async function load() {
    const table = $('pl-table');
    try {
      const { pricelists } = await adminApi('/api/admin/pricelists');
      if (!pricelists.length) {
        table.innerHTML = '<tbody><tr><td class="muted" style="padding:24px;">No pricelists uploaded yet.</td></tr></tbody>';
        return;
      }
      table.innerHTML = `<thead><tr><th>List</th><th>File</th><th>Size</th><th>Uploaded</th><th>By</th><th>Status</th><th></th></tr></thead><tbody>${
        pricelists.map(p => `<tr>
          <td>${escHtml(p.label)}</td>
          <td>${escHtml(p.original_filename)}</td>
          <td>${size(p.size_bytes)}</td>
          <td>${when(p.uploaded_at)}</td>
          <td>${escHtml(p.uploaded_by || '—')}</td>
          <td>${p.archived_at ? '<span class="muted">Previous</span>' : '<span class="stock-pill in">Current</span>'}</td>
          <td style="white-space:nowrap;">
            <button class="row-edit" data-dl="${escHtml(p.id)}" data-name="${escHtml(p.original_filename)}">Download</button>
            ${p.archived_at ? '' : `<button class="row-edit" data-archive="${escHtml(p.id)}">Archive</button>`}
          </td></tr>`).join('')
      }</tbody>`;
      table.querySelectorAll('[data-dl]').forEach(b => b.addEventListener('click', () => download(b.dataset.dl, b.dataset.name)));
      table.querySelectorAll('[data-archive]').forEach(b => b.addEventListener('click', () => archive(b.dataset.archive)));
    } catch (e) {
      table.innerHTML = `<tbody><tr><td class="err" style="padding:24px;">Couldn't load pricelists: ${escHtml(e.message)}</td></tr></tbody>`;
    }
  }

  async function loadStorage() {
    const el = $('storage-usage');
    try {
      const s = await adminApi('/api/admin/storage');
      const u = s.uploads || {};
      const parts = [`Database: ${size(s.databaseBytes)}${s.limitBytes ? ` of ${size(s.limitBytes)} (${Math.round(100 * s.databaseBytes / s.limitBytes)}%)` : ''}`];
      if (u.product_image) parts.push(`${u.product_image.count} product photo${u.product_image.count === 1 ? '' : 's'} (${size(u.product_image.bytes)})`);
      if (u.pricelist) parts.push(`${u.pricelist.count} pricelist file${u.pricelist.count === 1 ? '' : 's'} (${size(u.pricelist.bytes)})`);
      el.textContent = parts.join(' · ');
    } catch (e) {
      el.textContent = `Storage usage unavailable: ${e.message}`;
    }
  }

  async function upload() {
    const label = $('pl-label').value;
    const file = $('pl-file').files[0];
    if (!label) return status('Choose which pricelist this is (Tires, Mags, 4x4 or Other).');
    if (!file) return status('Choose a file to upload.');
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (!ALLOWED.includes(ext)) return status('Pricelists must be a PDF, Excel (.xlsx) or CSV file.');
    if (!file.size) return status('That file is empty.');
    if (file.size > MAX) return status('That file is larger than 20 MB.');

    const bar = $('pl-progress'), fill = $('pl-progress-bar'), btn = $('pl-upload-btn');
    bar.hidden = false; fill.style.width = '0%'; btn.disabled = true; status('Uploading…');
    try {
      const fd = new FormData();
      fd.append('label', label); // must come before the file so the server reads it first
      fd.append('file', file);
      const { pricelist } = await adminUpload('/api/admin/pricelists', fd, (p) => { fill.style.width = `${Math.round(p * 100)}%`; });
      status(`Uploaded "${pricelist.original_filename}" as the current ${pricelist.label} pricelist.`, true);
      $('pl-file').value = '';
      await load();
      await loadStorage();
    } catch (e) {
      status(`Not uploaded: ${e.message}`);
    } finally {
      bar.hidden = true; btn.disabled = false;
    }
  }

  async function download(id, name) {
    try {
      const res = await fetch(`${window.SILVERWIND_API_BASE}/api/admin/pricelists/${id}/download`, { credentials: 'include' });
      if (!res.ok) { let d = {}; try { d = await res.json(); } catch {} throw new Error(d.error || `Download failed (${res.status}).`); }
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (e) {
      status(e.message);
    }
  }

  async function archive(id) {
    if (!confirm('Archive this pricelist? It stays in the history but is no longer the current list.')) return;
    try {
      await adminApi(`/api/admin/pricelists/${id}`, { method: 'DELETE' });
      status('Archived.', true);
      await load();
    } catch (e) {
      status(e.message);
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    $('pl-upload-btn').addEventListener('click', upload);
    document.addEventListener('admin:ready', () => { load(); loadStorage(); });
  });
})();
