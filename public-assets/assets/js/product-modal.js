// Contact/inquiry modal — Tire Manila's flow is inquiry-based, not cart-based.
// Clicking "Contact Us" on a row shows the tire details and how to reach the shop.
document.addEventListener('DOMContentLoaded', () => {
  // only on pages that list products (tires, mags or 4x4)
  if (typeof TIRE_ROWS === 'undefined' && typeof MAG_ROWS === 'undefined' && typeof X4_ROWS === 'undefined') return;

  const modal = document.createElement('div');
  modal.className = 'product-modal';
  modal.id = 'product-modal';
  modal.setAttribute('aria-hidden', 'true');
  modal.innerHTML = `
    <div class="product-modal-backdrop" data-close="1"></div>
    <div class="product-modal-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <button class="product-modal-close" data-close="1" aria-label="Close">✕</button>
      <div class="product-modal-media inquiry-modal-media">
        <img id="modal-img" src="" alt="">
        <span class="product-badge" id="modal-badge"></span>
      </div>
      <div class="product-modal-body">
        <div class="product-brand" id="modal-brand"></div>
        <h3 id="modal-title"></h3>
        <p class="product-modal-count" id="modal-count"></p>
        <div class="product-modal-table-wrap" style="padding: 18px; display:flex; flex-direction:column; gap:10px;">
          <div style="font-family: var(--font-mono); font-size: 14px;">Call/Text: <b data-setting="contact_mobile">0916-XXX-XXXX</b></div>
          <div style="font-family: var(--font-mono); font-size: 14px;">Landline: <b data-setting="contact_landline">8XXX-XXXX</b></div>
          <div style="font-size: 13px; color: var(--ink-soft);">Mention the size and model above when you reach out — we'll confirm stock and installation schedule.</div>
        </div>
        <div class="pm-related" id="pm-related" hidden><h4 id="pm-related-title">Related</h4><div class="pm-related-grid" id="pm-related-grid"></div></div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  // contact numbers come from the admin "Site text & contact" settings, not hard-coded placeholders
  if (typeof DB !== 'undefined') DB.loadSettings().then((s) => DB.applySettings(s, modal)).catch(() => {});

  document.addEventListener('click', (e) => {
    const tireTrigger = e.target.closest('[data-inquire-id]');
    if (tireTrigger) {
      openModal(tireTrigger.dataset.inquireId, 'tire');
      return;
    }
    const magTrigger = e.target.closest('[data-inquire-mag-id]');
    if (magTrigger) {
      openModal(magTrigger.dataset.inquireMagId, 'mag');
      return;
    }
    const x4Trigger = e.target.closest('[data-inquire-x4-id]');
    if (x4Trigger) {
      openModal(x4Trigger.dataset.inquireX4Id, 'x4');
      return;
    }
    if (e.target.closest('[data-close]')) closeModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
  });

  function openModal(id, kind) {
    let r, title, badge, priceText;
    if (kind === 'x4') {
      const rows = window.CURRENT_X4_ROWS || (typeof X4_ROWS !== 'undefined' ? X4_ROWS : []);
      r = rows.find(x => x.id === id);
      if (!r) return;
      title = r.model;
      badge = r.category;
      priceText = r.price ? `${formatPeso(r.price)} SRP` : 'Contact for price';
    } else if (kind === 'mag') {
      const rows = window.CURRENT_MAG_ROWS || (typeof MAG_ROWS !== 'undefined' ? MAG_ROWS : []);
      r = rows.find(x => x.id === id);
      if (!r) return;
      const magSize = (typeof magSizeLabel === 'function') ? magSizeLabel(r) : (r.size || `${r.diameter}"`);
      title = `${r.model} — ${magSize}`;
      badge = (r.holes || []).length ? `${r.holes.join('/')}H` : '';
      priceText = r.price ? `${formatPeso(r.price)} SRP` : 'Contact for price';
    } else {
      const rows = window.CURRENT_TIRE_ROWS || (typeof TIRE_ROWS !== 'undefined' ? TIRE_ROWS : []);
      r = rows.find(x => x.id === id);
      if (!r) return;
      title = `${r.model} — ${r.size}`;
      badge = r.category;
      priceText = `${formatPeso(r.price)} SRP`;
    }

    const imgEl = document.getElementById('modal-img');
    const mediaEl = imgEl.closest('.product-modal-media');
    if (r.img) {
      const st = window.studioFor ? studioFor(r.img) : null;
      const cut = !st && window.cutoutFor ? cutoutFor(r.img) : null;
      if (mediaEl) { mediaEl.classList.toggle('is-studio', !!st); mediaEl.classList.toggle('is-cutout', !!cut); }
      imgEl.onerror = function () { if (imgEl.getAttribute('src') !== r.img) { if (mediaEl) mediaEl.classList.remove('is-cutout', 'is-studio'); imgEl.src = r.img; } };
      imgEl.src = st ? st.lg : cut ? cut.lg : (window.optImg ? optImg(r.img) : r.img);
      imgEl.alt = `${r.brand} ${title}`;
      if (mediaEl) mediaEl.style.display = '';
    } else {
      imgEl.removeAttribute('src');
      if (mediaEl) mediaEl.style.display = 'none';
    }
    document.getElementById('modal-badge').textContent = badge;
    document.getElementById('modal-brand').textContent = r.brand;
    document.getElementById('modal-title').textContent = title;
    const stock = r.liveStatus === 'OUT_OF_STOCK' ? 'Out of stock' : r.liveStatus === 'LOW_STOCK' ? `Low stock — ${r.liveStock} left`
      : r.liveStatus ? 'In stock'                       // confirmed by the live inventory feed
      : r.inStock === false ? 'Out of stock' : r.inStock === true ? 'In stock'   // set by the shop in admin
      : 'Ask for stock';                                  // no stock information: never claim it is in stock
    const pc = r.price != null && r.price !== '' && r.priceVerified !== true ? ' · For price confirmation' : '';
    document.getElementById('modal-count').textContent = `${priceText}${pc} · ${stock}`;
    renderRelated(r, kind);
    const panel = modal.querySelector('.product-modal-panel'); if (panel) panel.scrollTop = 0;

    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  // Related products: same rim size (mags/tires: exact tire size first), or same category / listed vehicle (4x4).
  function renderRelated(r, kind) {
    const box = document.getElementById('pm-related');
    const grid = document.getElementById('pm-related-grid');
    const rows = (kind === 'mag' ? window.CURRENT_MAG_ROWS : kind === 'tire' ? window.CURRENT_TIRE_ROWS : window.CURRENT_X4_ROWS) || [];
    let pool;
    if (kind === 'x4') {
      const fits = new Set(r.fits || []);
      pool = rows.filter(x => x.id !== r.id && (x.category === r.category || (x.fits || []).some(f => fits.has(f))))
        .sort((a, b) => (b.category === r.category) - (a.category === r.category));
    } else {
      pool = rows.filter(x => x.id !== r.id && Number(x.diameter) === Number(r.diameter))
        .sort((a, b) => ((b.size === r.size) - (a.size === r.size)) || ((b.brand === r.brand) - (a.brand === r.brand)));
    }
    // one card per distinct product photo + name, so the strip isn't four copies of the same wheel
    const seen = new Set(); const picks = [];
    for (const x of pool) { const k = `${x.img}|${x.model}`; if (seen.has(k)) continue; seen.add(k); picks.push(x); if (picks.length === 4) break; }
    if (!picks.length) { box.hidden = true; grid.innerHTML = ''; return; }
    const attr = kind === 'mag' ? 'data-inquire-mag-id' : kind === 'tire' ? 'data-inquire-id' : 'data-inquire-x4-id';
    document.getElementById('pm-related-title').textContent = kind === 'x4' ? 'Related parts' : `More ${r.diameter}-inch ${kind === 'mag' ? 'mags' : 'tires'}`;
    grid.innerHTML = picks.map(x => {
      const st = x.img && window.studioFor ? studioFor(x.img) : null;
      const cut = !st && x.img && window.cutoutFor ? cutoutFor(x.img) : null;
      const src = st ? st.sm : cut ? cut.sm : (x.img ? (window.optImg ? optImg(x.img) : x.img) : '');
      const name = kind === 'tire' ? `${x.size} ${x.brand}` : `${x.brand} ${x.model}`;
      return `<button type="button" class="pm-rel" ${attr}="${escHtml(x.id)}" aria-label="${escHtml('View ' + name)}">
        <span class="pm-rel-media${st ? ' is-studio' : cut ? '' : ' is-photo'}">${src ? `<img src="${escHtml(src)}" alt="" loading="lazy">` : ''}</span>
        <span class="pm-rel-name">${escHtml(name)}</span>
        <span class="pm-rel-price">${x.price ? escHtml(formatPeso(x.price)) : 'Ask'}</span>
      </button>`;
    }).join('');
    box.hidden = false;
  }

  function closeModal() {
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }
});
