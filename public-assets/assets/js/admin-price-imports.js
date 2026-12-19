/* admin-price-imports.js — "Price List Management" tab.
   Upload -> server checks every row -> admin reviews -> approves selected / all valid rows.
   Nothing changes on upload. Uses adminApi / adminUpload / escHtml from admin.js. */
(() => {
  const $ = (id) => document.getElementById(id);
  const API = '/api/admin/price-imports';
  const MAX = 5 * 1024 * 1024;
  const peso = (n) => n == null || n === '' ? '—' : '₱' + Number(n).toLocaleString('en-PH', { maximumFractionDigits: 2 });
  const when = (d) => d ? new Date(d).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
  const BADGE = {
    'READY FOR APPROVAL': 'ok', 'PRICE CHANGE DETECTED': 'change', 'SKU NOT FOUND': 'bad', 'DUPLICATE RECORD': 'bad',
    'INVALID PRICE': 'bad', 'AMBIGUOUS MATCH': 'warn', 'NEEDS MANUAL REVIEW': 'warn',
  };
  const ACTION = {
    'READY FOR APPROVAL': 'Approve to confirm the price', 'PRICE CHANGE DETECTED': 'Check the new price, then approve',
    'SKU NOT FOUND': 'Fix the SKU in the file', 'DUPLICATE RECORD': 'Keep one row per SKU', 'INVALID PRICE': 'Fix the price in the file',
    'AMBIGUOUS MATCH': 'Add the exact SKU', 'NEEDS MANUAL REVIEW': 'Read the message and fix the file',
  };
  const BATCH = { pending_review: 'Waiting for review', approved: 'Approved', partially_approved: 'Partly approved', rejected: 'Rejected', rolled_back: 'Rolled back', partially_rolled_back: 'Partly rolled back' };
  let current = null; // { batch, rows }

  const status = (msg, ok) => { const el = $('pi-status'); el.textContent = msg || ''; el.style.color = ok ? '#15803D' : ''; };
  const badge = (s) => `<span class="pi-badge ${BADGE[s] || ''}">${escHtml(s)}</span>`;

  async function download(path, name) {
    try {
      const res = await fetch(`${window.SILVERWIND_API_BASE}${path}`, { credentials: 'include' });
      if (!res.ok) { let d = {}; try { d = await res.json(); } catch {} throw new Error(d.error || `Download failed (${res.status}).`); }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await res.blob()); a.download = name;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (e) { status(e.message); }
  }

  async function upload() {
    const file = $('pi-file').files[0];
    if (!file) return status('Choose a .xlsx or .csv file first.');
    const ext = file.name.split('.').pop().toLowerCase();
    if (!['xlsx', 'csv'].includes(ext)) return status('Only .xlsx or .csv files. Macro-enabled files (.xlsm) are not accepted.');
    if (file.size > MAX) return status('The file is larger than 5 MB.');
    const fd = new FormData(); fd.append('file', file);
    const bar = $('pi-progress'), fill = $('pi-progress-bar');
    bar.hidden = false; fill.style.width = '0%'; status('Uploading and checking…', true);
    try {
      const { id, rowCount } = await adminUpload(API, fd, (p) => { fill.style.width = `${Math.round(p * 100)}%`; });
      status(`Checked ${rowCount} rows. No price has changed — review below.`, true);
      $('pi-file').value = '';
      await openBatch(id); await loadHistory();
    } catch (e) { status(e.message); }
    finally { bar.hidden = true; }
  }

  function renderRows() {
    const { batch, rows } = current;
    const pending = batch.status === 'pending_review';
    const only = $('pi-only-issues').checked;
    const list = only ? rows.filter(r => !r.approvable || r.decision === 'conflict') : rows;
    $('pi-table').innerHTML = `<thead><tr><th>${pending ? '<input type="checkbox" id="pi-all" aria-label="Select all valid rows">' : ''}</th>
      <th>Row</th><th>SKU</th><th>Product</th><th>Website price</th><th>Proposed price</th><th>Difference</th><th>%</th><th>Status</th><th>Required action / message</th></tr></thead><tbody>${
      list.map(r => {
        const o = r.old_price == null ? null : Number(r.old_price), n = r.new_price == null ? null : Number(r.new_price);
        const d = o != null && n != null ? n - o : null, pct = d != null && o ? d / o * 100 : null;
        const done = r.decision ? `<b>${escHtml(r.decision)}</b>${r.applied_at ? ' · applied' : ''}${r.rolled_back_at ? ' · rolled back' : ''}. ` : '';
        return `<tr class="${r.decision ? 'pi-done' : ''}">
          <td>${pending && r.approvable ? `<input type="checkbox" class="pi-row" value="${escHtml(r.id)}" aria-label="Approve row ${escHtml(r.row_number)}">` : ''}</td>
          <td class="num">${escHtml(r.row_number)}</td><td>${escHtml(r.sku || '—')}</td><td>${escHtml(r.product_label || r.raw?.['Product Name'] || '—')}</td>
          <td class="num">${peso(o)}</td><td class="num">${peso(n)}</td>
          <td class="num ${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${d == null ? '—' : (d > 0 ? '+' : '') + d.toLocaleString('en-PH')}</td>
          <td class="num">${pct == null ? '—' : (pct > 0 ? '+' : '') + pct.toFixed(1) + '%'}</td>
          <td>${badge(r.status)}</td>
          <td>${done}${escHtml(ACTION[r.status] || '')}${r.message ? ` — <span class="muted">${escHtml(r.message)}</span>` : ''}${r.rollback_note ? ` <i>${escHtml(r.rollback_note)}</i>` : ''}</td></tr>`;
      }).join('') || '<tr><td colspan="10" class="muted" style="padding:18px;">No rows need attention.</td></tr>'}</tbody>`;
    const all = $('pi-all');
    if (all) all.addEventListener('change', () => document.querySelectorAll('.pi-row').forEach(c => { c.checked = all.checked; }));
    $('pi-actions').querySelectorAll('#pi-approve-selected,#pi-approve-all,#pi-reject').forEach(b => { b.disabled = !pending; });
  }

  async function openBatch(id) {
    current = await adminApi(`${API}/${encodeURIComponent(id)}`);
    const { batch, rows } = current;
    $('pi-review').hidden = false;
    $('pi-review-title').textContent = `${batch.source_filename} — ${BATCH[batch.status] || batch.status}`;
    const counts = {}; rows.forEach(r => { counts[r.status] = (counts[r.status] || 0) + 1; });
    $('pi-summary').innerHTML = Object.entries(counts).map(([s, n]) => `<span class="pi-badge ${BADGE[s] || ''}">${escHtml(s)}: ${n}</span>`).join('');
    renderRows();
    $('pi-review').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function approve(all) {
    const { batch, rows } = current;
    const ids = all ? null : [...document.querySelectorAll('.pi-row:checked')].map(c => Number(c.value));
    const chosen = all ? rows.filter(r => r.approvable) : rows.filter(r => ids.includes(Number(r.id)));
    if (!chosen.length) return status('Select at least one row with status READY FOR APPROVAL or PRICE CHANGE DETECTED.');
    const changes = chosen.filter(r => r.status === 'PRICE CHANGE DETECTED').length;
    if (!confirm(`Apply ${chosen.length} row(s) from "${batch.source_filename}"?\n\n${changes} price change(s), ${chosen.length - changes} confirmation(s) of the current price.\nAll other rows keep their current website price.`)) return;
    try {
      const r = await adminApi(`${API}/${batch.id}/approve`, { method: 'POST', body: JSON.stringify(all ? { allValid: true, confirm: true } : { rowIds: ids, confirm: true }) });
      status(`Applied ${r.applied} row(s).${r.conflicts ? ` ${r.conflicts} not applied: the website price changed after upload.` : ''}`, !r.conflicts);
      await openBatch(batch.id); await loadHistory();
    } catch (e) { status(e.message); }
  }

  async function reject() {
    if (!confirm('Reject this import? No price will change. The file stays in the history.')) return;
    try {
      await adminApi(`${API}/${current.batch.id}/reject`, { method: 'POST', body: JSON.stringify({ confirm: true }) });
      status('Import rejected. No price changed.', true);
      await openBatch(current.batch.id); await loadHistory();
    } catch (e) { status(e.message); }
  }

  async function loadHistory() {
    try {
      const { batches } = await adminApi(API);
      $('pi-history').innerHTML = batches.length ? `<thead><tr><th>Uploaded</th><th>File</th><th>Rows</th><th>Status</th><th>Uploaded by</th><th>Approved / rejected by</th><th>Applied</th><th>Rolled back</th><th></th></tr></thead><tbody>${
        batches.map(b => `<tr>
          <td>${when(b.uploaded_at)}</td><td>${escHtml(b.source_filename)}</td><td class="num">${escHtml(b.row_count)}</td>
          <td>${escHtml(BATCH[b.status] || b.status)}</td><td>${escHtml(b.uploaded_by || '—')}</td>
          <td>${escHtml(b.decided_by || '—')}${b.decided_at ? '<br><span class="muted">' + when(b.decided_at) + '</span>' : ''}</td>
          <td class="num">${escHtml(b.applied_count)}</td>
          <td>${b.rolled_back_at ? escHtml(b.rolled_back_by || '') + '<br><span class="muted">' + when(b.rolled_back_at) + '</span>' : '—'}</td>
          <td style="white-space:nowrap;"><button class="row-edit" data-open="${escHtml(b.id)}">Open</button>
            ${['approved', 'partially_approved', 'partially_rolled_back'].includes(b.status) && b.applied_count ? `<button class="row-edit" data-rollback="${escHtml(b.id)}">Roll back…</button>` : ''}</td></tr>`).join('')
      }</tbody>` : '<tbody><tr><td class="muted" style="padding:20px;">No imports yet.</td></tr></tbody>';
      $('pi-history').querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => openBatch(b.dataset.open).catch(e => status(e.message))));
      $('pi-history').querySelectorAll('[data-rollback]').forEach(b => b.addEventListener('click', () => rollbackPreview(b.dataset.rollback)));
    } catch (e) { $('pi-history').innerHTML = `<tbody><tr><td class="err" style="padding:20px;">${escHtml(e.message)}</td></tr></tbody>`; }
  }

  let rollbackId = null;
  async function rollbackPreview(id) {
    try {
      const { batch, plan } = await adminApi(`${API}/${encodeURIComponent(id)}/rollback-preview`);
      rollbackId = id;
      $('pi-rollback').hidden = false;
      $('pi-rollback-title').textContent = `Roll back "${batch.source_filename}"`;
      $('pi-rollback-table').innerHTML = `<thead><tr><th>SKU</th><th>Product</th><th>Current price</th><th>Restores to</th><th>Action</th></tr></thead><tbody>${
        plan.map(p => `<tr><td>${escHtml(p.sku)}</td><td>${escHtml(p.product)}</td><td class="num">${peso(p.currentPrice)}</td><td class="num">${peso(p.restoresTo)}</td>
          <td>${p.action === 'restore' ? badge('READY FOR APPROVAL').replace('READY FOR APPROVAL', 'restore') : `<span class="pi-badge warn">manual reconciliation</span> <span class="muted">${escHtml(p.reason)}</span>`}</td></tr>`).join('')
        || '<tr><td colspan="5" class="muted" style="padding:16px;">Nothing left to roll back.</td></tr>'}</tbody>`;
      $('pi-rollback-confirm').disabled = !plan.some(p => p.action === 'restore');
      $('pi-rollback').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) { status(e.message); }
  }

  async function rollbackConfirm() {
    if (!rollbackId || !confirm('Restore the previous prices for the rows marked "restore"? This is recorded in the price history.')) return;
    try {
      const r = await adminApi(`${API}/${rollbackId}/rollback`, { method: 'POST', body: JSON.stringify({ confirm: true }) });
      status(`Rolled back ${r.restored} row(s).${r.manual ? ` ${r.manual} need manual reconciliation.` : ''}`, !r.manual);
      $('pi-rollback').hidden = true; await loadHistory();
      if (current?.batch.id === rollbackId) await openBatch(rollbackId);
    } catch (e) { status(e.message); }
  }

  document.addEventListener('DOMContentLoaded', () => {
    $('pi-upload-btn').addEventListener('click', upload);
    $('pi-current').addEventListener('click', () => download(`${API}/current-prices.csv`, `dubshop-current-prices-${new Date().toISOString().slice(0, 10)}.csv`));
    $('pi-approve-selected').addEventListener('click', () => approve(false));
    $('pi-approve-all').addEventListener('click', () => approve(true));
    $('pi-reject').addEventListener('click', reject);
    $('pi-edit').addEventListener('click', () => { $('pi-review').hidden = true; status('Fix the file and upload it again. Nothing was changed.', true); $('pi-file').focus(); });
    $('pi-report').addEventListener('click', () => current && download(`${API}/${current.batch.id}/report.csv`, `price-import-${current.batch.id.slice(0, 8)}-report.csv`));
    $('pi-only-issues').addEventListener('change', () => current && renderRows());
    $('pi-rollback-confirm').addEventListener('click', rollbackConfirm);
    $('pi-rollback-cancel').addEventListener('click', () => { $('pi-rollback').hidden = true; rollbackId = null; });
    document.addEventListener('admin:ready', loadHistory);
  });
})();
