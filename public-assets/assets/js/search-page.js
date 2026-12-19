/* search-page.js — search.html: one search across mags, tires and 4x4 parts.
   Results are grouped by product type and every card says what it is
   (Mags / wheel, Tire, 4x4 part). Uses the same data as the catalog pages
   (database first, built-in catalog files as fallback). */
document.addEventListener('DOMContentLoaded', async () => {
  'use strict';
  const e = (v) => window.escHtml(v);
  const SECTIONS = [
    { kind: 'mag', title: 'Mags', page: 'mags.html' },
    { kind: 'tire', title: 'Tires', page: 'shop.html' },
    { kind: 'x4', title: '4x4 parts & off-road tires', page: '4x4.html' },
  ];
  const PER_SECTION = 12;
  const summary = document.getElementById('search-summary');
  const notesEl = document.getElementById('search-page-notes');
  const out = document.getElementById('search-sections');
  const raw = (new URLSearchParams(location.search).get('q') || '').trim().slice(0, 120);

  let rows;
  try {
    const [m, t, x] = await Promise.all([DB.loadMags(), DB.loadTires(), DB.loadFourXFour()]);
    rows = { mag: await DB.enrichWithInventory(m), tire: await DB.enrichWithInventory(t), x4: await DB.enrichWithInventory(x) };
  } catch {
    rows = { mag: window.MAG_ROWS || [], tire: window.TIRE_ROWS || [], x4: window.X4_ROWS || [] };
  }
  // the product pop-up and the search suggestions read these
  window.CURRENT_MAG_ROWS = rows.mag; window.CURRENT_TIRE_ROWS = rows.tire; window.CURRENT_X4_ROWS = rows.x4;
  document.dispatchEvent(new CustomEvent('dub:rows', { detail: rows }));   // vehicle fitment panel (fitment-ui.js)

  const popular = () => window.SmartSearch.suggest('', [], 12)
    .map(s => `<a class="ss-chip" href="search.html?q=${encodeURIComponent(s.text)}">${e(s.text)}</a>`).join('');

  if (!raw) {
    const p = new URLSearchParams(location.search);
    if (p.get('make') || p.get('size')) { summary.textContent = ''; return; }   // vehicle / tire-size lookup only
    summary.textContent = 'What are you looking for?';
    out.innerHTML = `<section class="search-empty"><h2 class="section-title-sm">Popular searches</h2><div class="ss-chips">${popular()}</div></section>`;
    return;
  }

  const t0 = performance.now();
  const q = window.SmartSearch.parse(raw);
  const found = {};
  for (const s of SECTIONS) found[s.kind] = window.SmartSearch.search(rows[s.kind], s.kind, q);
  const ms = performance.now() - t0;
  const total = SECTIONS.reduce((n, s) => n + found[s.kind].length, 0);

  const fit = !!window.__fitShown;          // fitment-ui.js already answered this as a vehicle search
  if (fit && !total) { summary.textContent = ''; return; }
  summary.textContent = total
    ? `${total} ${fit ? 'other ' : ''}product${total === 1 ? '' : 's'} for “${raw}”`
    : `No products found for “${raw}”`;
  summary.dataset.ms = ms.toFixed(1);

  notesEl.innerHTML = window.SmartSearch.notes(q, { total, vehicleHits: total })
    .map(n => `<p class="ss-note is-${e(n.kind)}">${e(n.text)}</p>`).join('');

  if (!total) {
    out.innerHTML = `<section class="search-empty">
      <p>Tips: type just the rim size (<b>17</b> or <b>R17</b>), the tire size printed on your sidewall (<b>205/55R16</b>),
      a brand, or words like <b>mags lang</b> or <b>pang SUV</b>. Still stuck? <a href="index.html#contact">Contact us</a> — we'll find the right fit.</p>
      <h2 class="section-title-sm">Popular searches</h2><div class="ss-chips">${popular()}</div></section>`;
    return;
  }

  out.innerHTML = SECTIONS.filter(s => found[s.kind].length).map(s => {
    const list = found[s.kind];
    const more = list.length > PER_SECTION
      ? `<a class="btn btn-ghost search-more" href="${s.page}?q=${encodeURIComponent(raw)}">See all ${list.length} ${e(s.title.toLowerCase())} →</a>` : '';
    return `<section class="search-section" aria-labelledby="sec-${s.kind}">
      <div class="search-section-head"><h2 id="sec-${s.kind}">${e(s.title)}</h2><span class="results-count">${list.length} found</span></div>
      <div class="pgrid">${list.slice(0, PER_SECTION).map(r => window.ProductCard.html(r, s.kind, { showType: true, showWhy: true })).join('')}</div>
      ${more}
    </section>`;
  }).join('');
});
