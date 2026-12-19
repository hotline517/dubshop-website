// ============================================================
// Admin panel — products, prices, photos and site text.
// Every change goes to the backend (Express + PostgreSQL). Success and
// error messages come from the server's real response — nothing is
// reported as saved unless the server confirmed it.
// ============================================================

const ADMIN_API_BASE = window.SILVERWIND_API_BASE || (window.adminAuthConfig && window.adminAuthConfig.apiBaseUrl) || 'https://silverwind-website.onrender.com';

// tab name -> catalog kind on the server
const KIND = { tires: 'tire', mags: 'mag', fourxfour: 'fourxfour' };

let currentTab = 'tires';
let cache = { tires: [], mags: [], fourxfour: [] };
let editing = { table: null, row: null, pendingImageDelete: null };

const peso = (v) => '₱' + Number(v).toLocaleString('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const mediaIdOf = (url) => { const m = /\/api\/media\/([0-9a-f-]{36})$/i.exec(url || ''); return m ? m[1] : null; };

// JSON request to the admin API. Throws an Error carrying the server's message.
async function adminApi(path, opts = {}) {
  let res;
  try {
    res = await fetch(`${ADMIN_API_BASE}${path}`, {
      credentials: 'include',
      ...opts,
      headers: { 'X-DubShop-Admin': '1', ...(opts.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...opts.headers },
    });
  } catch {
    throw Object.assign(new Error("Can't reach the server. Check your connection and try again."), { status: 0 });
  }
  let data = {};
  try { data = await res.json(); } catch {}
  if (res.status === 401) { showLogin('Your session ended. Please sign in again.'); }
  if (!res.ok) throw Object.assign(new Error(data.error || `The server returned an error (${res.status}).`), { status: res.status });
  return data;
}

// File upload with a progress callback (fetch has no upload progress).
function adminUpload(path, formData, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${ADMIN_API_BASE}${path}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-DubShop-Admin', '1');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
    xhr.onload = () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText); } catch {}
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new Error(data.error || `Upload failed (${xhr.status}).`));
    };
    xhr.onerror = () => reject(new Error("Upload failed — can't reach the server."));
    xhr.send(formData);
  });
}
window.adminApi = adminApi;
window.adminUpload = adminUpload;

const TABLE_CONFIGS = {
  tires: {
    columns: ['img', 'brand', 'model', 'size', 'category', 'price', 'inStock'],
    headers: ['Photo', 'Brand', 'Model', 'Size', 'Category', 'Price', 'Stock', ''],
    fields: [
      { key: 'brand', label: 'Brand', type: 'text', required: true },
      { key: 'model', label: 'Model', type: 'text', required: true },
      { key: 'size', label: 'Size — e.g. 175/70R13', type: 'text', required: true },
      { key: 'width', label: 'Width', type: 'number' },
      { key: 'aspect', label: 'Aspect ratio', type: 'number' },
      { key: 'diameter', label: 'Rim diameter', type: 'number' },
      { key: 'category', label: 'Category', type: 'text' },
      { key: 'price', label: 'Price (₱)', type: 'price', required: true },
      { key: 'inStock', label: 'In stock', type: 'checkbox' },
      { key: 'priceVerified', label: 'Price verified (removes "For price confirmation")', type: 'checkbox', defaultOff: true },
      { key: 'hidden', label: 'Hidden from shop (record kept)', type: 'checkbox', defaultOff: true },
      { key: 'inventorySku', label: 'Linked inventory SKU (optional)', type: 'text' },
      { key: 'vehicle', label: 'Verified fits — vehicles, comma separated (only confirmed fitment; used by search)', type: 'text', full: true },
      { key: 'keywords', label: 'Search keywords / aliases, comma separated (e.g. stock size, pang SUV, OEM)', type: 'text', full: true },
      { key: 'img', label: 'Photo', type: 'image', full: true },
    ],
  },
  mags: {
    columns: ['img', 'brand', 'model', 'magSize', 'holes', 'price', 'inStock'],
    headers: ['Photo', 'Brand', 'Model', 'Size', 'Holes', 'Price', 'Stock', ''],
    fields: [
      { key: 'brand', label: 'Brand', type: 'text', required: true },
      { key: 'model', label: 'Model', type: 'text', required: true },
      { key: 'finish', label: 'Finish / colour', type: 'text' },
      { key: 'diameter', label: 'Rim diameter (inches)', type: 'number', required: true },
      { key: 'width', label: 'Rim width', type: 'text' },
      { key: 'holes', label: 'Holes — comma separated', type: 'holesArray' },
      { key: 'pcd', label: 'PCD / bolt pattern (e.g. 139.7 or 100/114.3)', type: 'text' },
      { key: 'offset', label: 'Offset (ET)', type: 'text' },
      { key: 'cb', label: 'Center bore (mm)', type: 'text' },
      { key: 'price', label: 'Price (₱) — leave blank for "Contact for price"', type: 'price' },
      { key: 'variant', label: 'Variant label (optional)', type: 'text' },
      { key: 'listedUnder', label: 'Listed under (optional)', type: 'text' },
      { key: 'inStock', label: 'In stock', type: 'checkbox' },
      { key: 'priceVerified', label: 'Price verified (removes "For price confirmation")', type: 'checkbox', defaultOff: true },
      { key: 'hidden', label: 'Hidden from shop (record kept)', type: 'checkbox', defaultOff: true },
      { key: 'inventorySku', label: 'Linked inventory SKU (optional)', type: 'text' },
      { key: 'vehicle', label: 'Verified fits — vehicles, comma separated (only confirmed fitment; used by search)', type: 'text', full: true },
      { key: 'keywords', label: 'Search keywords / aliases, comma separated (e.g. stock size, pang SUV, OEM)', type: 'text', full: true },
      { key: 'img', label: 'Photo', type: 'image', full: true },
    ],
  },
  fourxfour: {
    columns: ['img', 'brand', 'model', 'category', 'spec', 'price', 'inStock'],
    headers: ['Photo', 'Brand', 'Model', 'Category', 'Spec', 'Price', 'Stock', ''],
    fields: [
      { key: 'brand', label: 'Brand', type: 'text' },
      { key: 'model', label: 'Model / name', type: 'text', required: true },
      { key: 'category', label: 'Category', type: 'text' },
      { key: 'spec', label: 'Spec / description', type: 'textarea', full: true },
      { key: 'vehicle', label: 'Fits which vehicles', type: 'text', full: true },
      { key: 'price', label: 'Price (₱) — leave blank for "Contact for price"', type: 'price' },
      { key: 'inStock', label: 'In stock', type: 'checkbox' },
      { key: 'priceVerified', label: 'Price verified (removes "For price confirmation")', type: 'checkbox', defaultOff: true },
      { key: 'hidden', label: 'Hidden from shop (record kept)', type: 'checkbox', defaultOff: true },
      { key: 'inventorySku', label: 'Linked inventory SKU (optional)', type: 'text' },
      { key: 'keywords', label: 'Search keywords / aliases, comma separated (e.g. stock size, pang SUV, OEM)', type: 'text', full: true },
      { key: 'img', label: 'Photo', type: 'image', full: true },
    ],
  },
};

document.addEventListener('DOMContentLoaded', () => {
  checkAdminSession();

  document.getElementById('login-btn').addEventListener('click', doLogin);
  document.getElementById('login-password').addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(); });
  document.getElementById('login-email').addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(); });
  document.getElementById('logout-btn').addEventListener('click', async () => {
    try { await adminApi('/api/agent/logout', { method: 'POST' }); } catch {}
    location.reload();
  });

  document.querySelectorAll('.admin-tab').forEach(tab => tab.addEventListener('click', () => switchTab(tab.dataset.tab)));
  document.querySelectorAll('[data-add]').forEach(btn => btn.addEventListener('click', () => openEditModal(btn.dataset.add, null)));
  document.querySelectorAll('#edit-modal [data-modal-close]').forEach(el => el.addEventListener('click', closeEditModal));
  document.getElementById('save-item').addEventListener('click', saveItem);
  document.getElementById('delete-item').addEventListener('click', deleteItem);
  ['tires', 'mags', 'fourxfour'].forEach(t => document.getElementById(`${t}-search`).addEventListener('input', () => renderTable(t)));
  document.getElementById('save-settings').addEventListener('click', saveSettings);
});

function showLogin(message) {
  document.getElementById('admin-panel').style.display = 'none';
  document.getElementById('login-gate').style.display = 'flex';
  if (message) document.getElementById('login-error').textContent = message;
}

async function checkAdminSession() {
  try {
    const res = await fetch(`${ADMIN_API_BASE}/api/agent/me`, { credentials: 'include' });
    if (!res.ok) throw new Error();
    const { agent } = await res.json();
    if (agent.role !== 'admin') {
      try { await adminApi('/api/agent/logout', { method: 'POST' }); } catch {}
      showLogin('This account is an Agent account — sign in at the Dealer Application Portal instead.');
      return;
    }
    showPanel();
  } catch {
    showLogin();
  }
}

async function doLogin() {
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  const errEl = document.getElementById('login-error');
  errEl.textContent = '';
  if (!email || !password) { errEl.textContent = 'Enter your email and password.'; return; }
  try {
    const data = await adminApi('/api/agent/login', { method: 'POST', body: JSON.stringify({ email, password }) });
    if (data.agent.role !== 'admin') {
      try { await adminApi('/api/agent/logout', { method: 'POST' }); } catch {}
      errEl.textContent = 'This account is an Agent account — sign in at the Dealer Application Portal instead.';
      return;
    }
    showPanel();
  } catch (e) {
    errEl.textContent = e.status === 401 ? 'Incorrect email or password.' : e.message;
  }
}

async function showPanel() {
  document.getElementById('login-gate').style.display = 'none';
  document.getElementById('admin-panel').style.display = 'block';
  await loadAllTables();
  await loadSettingsForm();
  document.dispatchEvent(new Event('admin:ready'));
}

function switchTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.admin-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tab));
  document.querySelectorAll('.admin-section').forEach(s => s.hidden = true);
  document.getElementById(`tab-${tab}`).hidden = false;
}

// ---------- LOAD + RENDER TABLES ----------
async function loadTable(table) {
  const countEl = document.getElementById(`${table}-count`);
  try {
    const { items } = await adminApi(`/api/admin/catalog/${KIND[table]}`);
    cache[table] = items;
    renderTable(table);
  } catch (e) {
    cache[table] = [];
    document.getElementById(`${table}-table`).innerHTML =
      `<tbody><tr><td class="err" style="padding:24px;">Couldn't load products: ${escHtml(e.message)}</td></tr></tbody>`;
    countEl.textContent = '';
  }
}

async function loadAllTables() {
  await Promise.all(['tires', 'mags', 'fourxfour'].map(loadTable));
}

function renderTable(table) {
  const cfg = TABLE_CONFIGS[table];
  const search = document.getElementById(`${table}-search`).value.toLowerCase().replace(/\s+/g, '');
  let rows = cache[table] || [];
  if (search) rows = rows.filter(r => JSON.stringify(r).toLowerCase().replace(/\s+/g, '').includes(search));

  document.getElementById(`${table}-count`).textContent = `${rows.length} item${rows.length === 1 ? '' : 's'}`;
  const el = document.getElementById(`${table}-table`);
  const thead = `<thead><tr>${cfg.headers.map(h => `<th>${escHtml(h)}</th>`).join('')}</tr></thead>`;
  const tbody = rows.map(r => {
    const cells = cfg.columns.map(col => {
      if (col === 'img') return `<td>${r.img ? `<img src="${escHtml(r.img)}" alt="" loading="lazy">` : '—'}</td>`;
      if (col === 'inStock') return `<td><span class="stock-pill ${r.inStock !== false ? 'in' : 'out'}">${r.inStock !== false ? 'In stock' : 'Out'}</span>${r.hidden === true ? ' <span class="stock-pill out">Hidden</span>' : ''}</td>`;
      if (col === 'price') return `<td>${r.price != null ? peso(r.price) : '<span class="muted">Contact for price</span>'}</td>`;
      if (col === 'holes') return `<td>${Array.isArray(r.holes) && r.holes.length ? escHtml(r.holes.join('/')) + 'H' : '—'}</td>`;
      if (col === 'magSize') return `<td>${escHtml(r.width ? `${r.diameter}x${r.width}` : (r.diameter ? `${r.diameter}"` : '—'))}</td>`;
      return `<td>${r[col] == null || r[col] === '' ? '—' : escHtml(r[col])}</td>`;
    }).join('');
    return `<tr>${cells}<td><button class="row-edit" data-edit="${escHtml(table)}:${escHtml(r.id)}">Edit</button></td></tr>`;
  }).join('');
  const empty = (cache[table] || []).length
    ? 'No items match your filter.'
    : 'No products in the database yet. Add one, or run the one-time catalog import (scripts/seed-catalog.js).';
  el.innerHTML = thead + `<tbody>${tbody || `<tr><td colspan="${cfg.headers.length}" style="text-align:center; color:var(--ink-soft); padding:24px;">${empty}</td></tr>`}</tbody>`;

  el.querySelectorAll('[data-edit]').forEach(btn => {
    btn.addEventListener('click', () => {
      const [t, id] = btn.dataset.edit.split(':');
      openEditModal(t, cache[t].find(r => String(r.id) === id));
    });
  });
}

// ---------- EDIT MODAL ----------
function openEditModal(table, row) {
  editing = { table, row, pendingImageDelete: null };
  const cfg = TABLE_CONFIGS[table];
  const singular = table === 'fourxfour' ? '4x4 item' : table.slice(0, -1);
  document.getElementById('edit-title').textContent = row ? `Edit ${singular}` : `Add new ${singular}`;
  document.getElementById('edit-error').textContent = '';
  document.getElementById('delete-item').style.display = row ? '' : 'none';
  setSaving(false);

  document.getElementById('edit-fields').innerHTML = cfg.fields.map(f => {
    let val = row ? row[f.key] : '';
    if (f.type === 'holesArray' && Array.isArray(val)) val = val.join(',');
    if (val == null) val = '';
    const full = f.full ? 'full' : '';
    const label = `<span>${escHtml(f.label)}${f.required ? ' *' : ''}</span>`;
    if (f.type === 'checkbox') {
      // defaultOff flags (hidden, priceVerified) are on only when explicitly true; inStock is on unless false
      const checked = f.defaultOff ? (row ? row[f.key] === true : false) : (row ? row[f.key] !== false : true);
      return `<label class="fld ${full}">${label}<input type="checkbox" data-field="${f.key}" ${checked ? 'checked' : ''} style="width:auto;"></label>`;
    }
    if (f.type === 'textarea') return `<label class="fld ${full}">${label}<textarea data-field="${f.key}">${escHtml(val)}</textarea></label>`;
    if (f.type === 'image') {
      return `<div class="fld ${full} img-field">${label}
        <div class="img-field-row">
          <img class="img-preview" id="img-preview" src="${escHtml(val)}" alt="" ${val ? '' : 'hidden'}>
          <div class="img-field-controls">
            <input type="file" id="img-file" accept="image/jpeg,image/png,image/webp" aria-label="Choose a photo to upload">
            <div class="img-field-buttons">
              <button type="button" class="btn btn-outline-dark" id="img-upload-btn">Upload photo</button>
              <button type="button" class="btn btn-danger" id="img-remove-btn" ${val ? '' : 'hidden'}>Remove photo</button>
            </div>
            <div class="upload-progress" id="img-progress" hidden><div class="upload-progress-bar" id="img-progress-bar"></div></div>
            <p class="muted img-help">JPEG, PNG or WebP, up to 8 MB. Or type a site path (assets/...).</p>
            <input type="text" data-field="img" id="img-path" value="${escHtml(val)}" placeholder="assets/... or uploaded photo" aria-label="Photo path">
          </div>
        </div></div>`;
    }
    const inputType = (f.type === 'number' || f.type === 'price') ? 'number' : 'text';
    const extra = f.type === 'price' ? 'min="0" step="0.01" inputmode="decimal"' : (f.type === 'number' ? 'step="any"' : '');
    return `<label class="fld ${full}">${label}<input type="${inputType}" data-field="${f.key}" value="${escHtml(val)}" ${extra}></label>`;
  }).join('');

  wireImageField();
  document.getElementById('edit-modal').classList.add('is-open');
  document.getElementById('edit-modal').setAttribute('aria-hidden', 'false');
}

function wireImageField() {
  const fileEl = document.getElementById('img-file');
  const pathEl = document.getElementById('img-path');
  const preview = document.getElementById('img-preview');
  const removeBtn = document.getElementById('img-remove-btn');
  const errEl = document.getElementById('edit-error');
  const setImage = (url) => {
    pathEl.value = url || '';
    preview.hidden = !url; if (url) preview.src = url; else preview.removeAttribute('src');
    removeBtn.hidden = !url;
  };
  pathEl.addEventListener('input', () => setImage(pathEl.value.trim()));

  document.getElementById('img-upload-btn').addEventListener('click', async () => {
    errEl.textContent = '';
    const file = fileEl.files[0];
    if (!file) { errEl.textContent = 'Choose a photo first.'; return; }
    if (file.size > 8 * 1024 * 1024) { errEl.textContent = 'That photo is larger than 8 MB.'; return; }
    const bar = document.getElementById('img-progress');
    const fill = document.getElementById('img-progress-bar');
    bar.hidden = false; fill.style.width = '0%';
    setSaving(true);
    try {
      const fd = new FormData(); fd.append('file', file);
      const data = await adminUpload('/api/admin/uploads/images', fd, (p) => { fill.style.width = `${Math.round(p * 100)}%`; });
      setImage(data.url);
      fileEl.value = '';
      showToast(data.duplicate ? 'This photo was already uploaded — reusing it. Save to apply.' : 'Photo uploaded. Save to apply it to this product.');
    } catch (e) {
      errEl.textContent = e.message;
    } finally {
      bar.hidden = true; setSaving(false);
    }
  });

  removeBtn.addEventListener('click', () => {
    if (!confirm('Remove the photo from this product? The product will show without a photo after you save.')) return;
    editing.pendingImageDelete = mediaIdOf(pathEl.value);
    setImage('');
  });
}

function setSaving(on) {
  ['save-item', 'delete-item'].forEach(id => { document.getElementById(id).disabled = on; });
}

function closeEditModal() {
  document.getElementById('edit-modal').classList.remove('is-open');
  document.getElementById('edit-modal').setAttribute('aria-hidden', 'true');
}

function readForm(cfg) {
  const payload = {};
  for (const f of cfg.fields) {
    const el = document.querySelector(`#edit-fields [data-field="${f.key}"]`);
    if (f.type === 'checkbox') { payload[f.key] = el.checked; continue; }
    const v = el.value.trim();
    if (f.required && !v) throw new Error(`"${f.label}" is required.`);
    if (f.type === 'number' || f.type === 'price') {
      if (v === '') { payload[f.key] = null; continue; }
      const n = Number(v);
      if (!Number.isFinite(n)) throw new Error(`"${f.label}" must be a number.`);
      if (f.type === 'price' && n < 0) throw new Error('Price cannot be negative.');
      payload[f.key] = f.type === 'price' ? Math.round(n * 100) / 100 : n;
      continue;
    }
    if (f.type === 'holesArray') {
      const parts = v ? v.split(',').map(x => x.trim()).filter(Boolean) : [];
      const nums = parts.map(x => Number(x));
      if (nums.some(n => !Number.isInteger(n) || n <= 0)) throw new Error('Holes must be whole numbers, e.g. 5 or 5,6.');
      payload[f.key] = nums; continue;
    }
    payload[f.key] = v === '' ? null : v;
  }
  return payload;
}

async function saveItem() {
  const { table, row } = editing;
  const cfg = TABLE_CONFIGS[table];
  const errEl = document.getElementById('edit-error');
  errEl.textContent = '';
  let payload;
  try { payload = readForm(cfg); } catch (e) { errEl.textContent = e.message; return; }

  if (row && row.price != null && payload.price == null) {
    if (!confirm('The price is blank. Remove the price from this product? The website will show "Contact for price".')) return;
    payload.confirmClearPrice = true;
  }

  setSaving(true);
  try {
    if (row) {
      payload.expectedUpdatedAt = row.updatedAt;
      await adminApi(`/api/admin/catalog/${KIND[table]}/${encodeURIComponent(row.id)}`, { method: 'PATCH', body: JSON.stringify(payload) });
    } else {
      delete payload.confirmClearPrice;
      await adminApi(`/api/admin/catalog/${KIND[table]}`, { method: 'POST', body: JSON.stringify(payload) });
    }
  } catch (e) {
    errEl.textContent = e.message;
    setSaving(false);
    return;
  }

  // the product no longer uses the removed photo: archive it (kept if another product still uses it)
  let note = '';
  if (editing.pendingImageDelete) {
    try { await adminApi(`/api/admin/uploads/images/${editing.pendingImageDelete}`, { method: 'DELETE' }); }
    catch (e) { if (e.status === 409) note = ' The photo is still used by another product, so it was kept.'; }
  }
  closeEditModal();
  showToast((row ? 'Saved.' : 'Added.') + note);
  await loadTable(table);
}

async function deleteItem() {
  const { table, row } = editing;
  if (!row) return;
  if (!confirm(`Delete "${[row.brand, row.model].filter(Boolean).join(' ')}"? It will disappear from the website. This can't be undone.`)) return;
  setSaving(true);
  try {
    await adminApi(`/api/admin/catalog/${KIND[table]}/${encodeURIComponent(row.id)}`, { method: 'DELETE' });
  } catch (e) {
    document.getElementById('edit-error').textContent = e.message;
    setSaving(false);
    return;
  }
  closeEditModal();
  showToast('Deleted.');
  await loadTable(table);
}

// ---------- SETTINGS TAB ----------
const SETTINGS_LABELS = {
  contact_mobile: 'Mobile number',
  contact_landline: 'Landline',
  contact_email: 'Email',
  contact_location: 'Location line',
  hero_subtitle: 'Home hero — subtitle',
  mags_page_title: 'Mags page title',
  mags_page_subtitle: 'Mags page subtitle',
  tire_page_title: 'Tire page title',
  tire_page_subtitle: 'Tire page subtitle',
  x4_page_title: '4x4 page title',
  x4_page_subtitle: '4x4 page subtitle',
};

async function loadSettingsForm() {
  const el = document.getElementById('settings-form');
  let settings;
  try { settings = await adminApi('/api/settings'); }
  catch (e) { el.innerHTML = `<p class="err">Couldn't load site text: ${escHtml(e.message)}</p>`; return; }
  el.innerHTML = Object.entries(SETTINGS_LABELS).map(([key, label]) => `
    <label class="fld"><span>${escHtml(label)}</span>
      <input type="text" maxlength="500" data-setting-field="${key}" value="${escHtml(settings[key] || '')}" placeholder="Not set — website shows its default">
    </label>`).join('');
}

async function saveSettings() {
  const patch = {};
  document.querySelectorAll('[data-setting-field]').forEach(inp => { patch[inp.dataset.settingField] = inp.value; });
  const noteEl = document.getElementById('settings-saved');
  const btn = document.getElementById('save-settings');
  btn.disabled = true; noteEl.textContent = 'Saving…'; noteEl.style.color = '';
  try {
    await adminApi('/api/settings', { method: 'PATCH', body: JSON.stringify(patch) });
    noteEl.style.color = '#15803D'; noteEl.textContent = 'Saved ✓';
    setTimeout(() => { noteEl.textContent = ''; }, 3000);
  } catch (e) {
    noteEl.style.color = '#B91C1C'; noteEl.textContent = `Not saved: ${e.message}`;
  } finally {
    btn.disabled = false;
  }
}

// ---------- TOAST ----------
let toastTimer = null;
function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('is-visible'), 3200);
}
window.showToast = showToast;
