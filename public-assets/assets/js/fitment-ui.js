/* fitment-ui.js — "Find by vehicle" on search.html.
   Customer picks (or types) make, model and year -> stock tire size -> close tire sizes DubShop
   sells -> mags that match the bolt pattern. Tire suggestions never depend on wheel data.
   Product rows come from search-page.js (event 'dub:rows'); nothing here changes any product. */
(function () {
  'use strict';
  const F = window.Fitment;
  const e = (v) => window.escHtml(v);
  const peso = (n) => (window.formatPeso ? window.formatPeso(n) : '₱' + Number(n).toLocaleString());
  const params = new URLSearchParams(location.search);
  const SHOW_CARDS = 4;

  const SOURCE = {
    official: 'Official Philippine brochure',
    fleet: 'Government fleet record (limited evidence)',
    common: 'Retailer list of common sizes (not proof of factory size)',
  };
  const CONF = {
    'Source-checked': { label: 'Source-checked', cls: 'is-good' },
    'Reference data': { label: 'Reference data — confirm on the car', cls: '' },
    'I-verify muna': { label: 'Not yet confirmed — measure before fitting', cls: 'is-warn' },
  };

  function sourceBadge(cfg) {
    if (cfg.from === 'research') {
      const t = SOURCE[cfg.sourceClass] || cfg.sourceLabel || 'Research file';
      return `<span class="fit-src ${cfg.sourceClass === 'official' ? 'is-good' : 'is-warn'}">${e(t)}</span>`;
    }
    if (cfg.from === 'own') return '<span class="fit-src">Size you entered</span>';
    const c = CONF[cfg.confidence] || { label: cfg.confidence || 'Reference data', cls: '' };
    return `<span class="fit-src ${c.cls}">Supplementary PCD guide · ${e(c.label)}</span>`;
  }

  // −3% … +3% scale with the stock size in the middle: the one visual on the page
  function gauge(diff) {
    const span = F.CLOSE_PCT;
    const x = Math.max(0, Math.min(100, 50 + diff / span * 50));
    return `<span class="fit-gauge" aria-hidden="true"><span class="fit-gauge-mid"></span><span class="fit-gauge-dot" style="left:${x.toFixed(1)}%"></span></span>`;
  }

  // ---------- form ----------
  function form(sel) {
    const makes = F.makes();
    const opt = (v, cur, label) => `<option value="${e(v)}"${v === cur ? ' selected' : ''}>${e(label ?? v)}</option>`;
    const models = sel.make ? F.models(sel.make) : [];
    const span = sel.make && sel.model ? F.yearSpan(sel.make, sel.model) : null;
    const years = [];
    if (span) for (let y = span[1]; y >= span[0]; y--) years.push(y);
    return `<form class="fit-form" action="search.html" method="get" aria-label="Find tires by vehicle">
      <label><span>Make</span><select name="make" data-fit="make" required>${opt('', sel.make, 'Choose make')}${makes.map(m => opt(m, sel.make)).join('')}</select></label>
      <label><span>Model</span><select name="model" data-fit="model" ${models.length ? '' : 'disabled'} required>${opt('', sel.model, 'Choose model')}${models.map(m => opt(m, sel.model)).join('')}</select></label>
      <label><span>Year</span><select name="year" data-fit="year" ${years.length ? '' : 'disabled'}>${opt('', sel.year ? String(sel.year) : '', years.length ? 'Choose year' : '—')}${years.map(y => opt(String(y), sel.year ? String(sel.year) : '', String(y))).join('')}</select></label>
      <button class="btn btn-primary" type="submit">Find sizes</button>
    </form>
    <p class="fit-form-alt">Or type it in the search box above, e.g. <a href="search.html?q=Toyota%20Vios%202005">Toyota Vios 2005</a>.
      Know your tire size? <a href="#fit-own">Start from your own tire</a>.</p>`;
  }

  function wireForm(root) {
    const f = root.querySelector('.fit-form'); if (!f) return;
    const go = () => {
      const make = f.make.value, model = f.model.value, year = f.year.value;
      const p = new URLSearchParams(); if (make) p.set('make', make); if (model && make) p.set('model', model);
      if (year && model) p.set('year', year);
      root.querySelector('[data-fit-form]').innerHTML = form({ make, model: model && F.models(make).includes(model) ? model : '', year: year ? +year : null });
      wireForm(root);
    };
    f.make.addEventListener('change', () => { f.model.value = ''; f.year.value = ''; go(); });
    f.model.addEventListener('change', () => { f.year.value = ''; go(); });
  }

  // ---------- result ----------
  function productCards(products) {
    const list = products.slice(0, SHOW_CARDS).map(r => window.ProductCard.html(r, 'tire', {})).join('');
    return `<div class="pgrid fit-pgrid">${list}</div>`;
  }

  function sizeRow(item, base, cfg, open) {
    const n = item.products.length;
    const from = item.products.find(p => p.price != null);
    const warns = item.diff === 0 && item.t && item.t.w === base.w && item.t.r === base.r ? [] : F.tireWarnings(item, base, cfg);
    const more = n > SHOW_CARDS ? `<a class="btn btn-ghost search-more" href="shop.html?q=${encodeURIComponent(item.size)}">See all ${n} in ${e(item.size)} →</a>` : '';
    return `<details class="fit-size"${open ? ' open' : ''}>
      <summary>
        <span class="fit-size-name">${e(item.size)}</span>
        <span class="fit-size-diff">${item.diff === 0 ? 'Stock size' : F.fmtPct(item.diff) + ' vs stock'}</span>
        ${item.t ? gauge(item.diff) : ''}
        <span class="fit-size-count">${n} product${n === 1 ? '' : 's'}${from ? ' · from ' + e(peso(from.price)) : ''}</span>
      </summary>
      ${warns.length ? `<ul class="fit-warn">${warns.map(w => `<li>${e(w)}</li>`).join('')}</ul>` : ''}
      ${productCards(item.products)}${more}
    </details>`;
  }

  function tireBlock(cfg, tireRows, idx) {
    const base = cfg.tire;
    const rec = F.recommend(cfg, tireRows);
    const g = rec.groups;
    const odmm = base.a != null ? `${F.od(base).toFixed(0)} mm overall diameter` : 'Commercial size — no aspect ratio printed, so only this exact size is matched';
    const group = (key, title, help, items, openFirst) => items.length ? `
      <div class="fit-group fit-group-${key}">
        <h4>${e(title)} <span>${items.length} size${items.length === 1 ? '' : 's'}</span></h4>
        <p class="fit-help">${e(help)}</p>
        ${items.map((it, i) => sizeRow(it, base, cfg, openFirst && i === 0)).join('')}
      </div>` : '';
    const noStock = !g.stock.length ? `<p class="ss-note">We don't carry ${e(base.size)} right now. The close sizes below are the alternatives we do sell.</p>` : '';
    const empty = !g.stock.length && !g.close.length && !g.plus.length
      ? `<p class="ss-note is-warn">None of our tires is within ±${F.CLOSE_PCT}% of ${e(base.size)}. <a href="index.html#contact">Message us</a> and we'll source one.</p>` : '';
    return `<section class="fit-config" aria-labelledby="fit-cfg-${idx}">
      <div class="fit-stock">
        <p class="fit-eyebrow">Stock tire${cfg.variant ? ' · ' + e(cfg.variant) : ''}</p>
        <h3 id="fit-cfg-${idx}">${e(base.size)}${base.load ? ` <small>${e(base.load + base.speed)}</small>` : ''}</h3>
        <p class="fit-stock-meta">${e(odmm)}${cfg.wheel ? ' · stock wheel ' + e(cfg.wheel) : ''}${cfg.gen ? ' · ' + e(cfg.gen) + ' (' + e(cfg.years) + ')' : ''}</p>
        <p>${sourceBadge(cfg)}${cfg.url ? ` <a class="fit-src-link" href="${e(cfg.url)}" target="_blank" rel="noopener">View source</a>` : ''}</p>
      </div>
      ${noStock}${empty}
      ${group('stock', 'Same as stock', 'Exactly your original size.', g.stock, true)}
      ${group('close', 'Stock-like — fits your stock wheels', `Same ${base.r}-inch wheel, overall diameter within ±${F.CLOSE_PCT}% of stock. Closest first.`, g.close, !g.stock.length)}
      ${group('plus', 'Upgrade — needs bigger wheels', `${base.r + 1}- or ${base.r + 2}-inch wheels with a lower-profile tire, same overall height (±${F.CLOSE_PCT}%). See matching mags below.`, g.plus, false)}
    </section>`;
  }

  function wheelBlock(res, magRows) {
    if (!res.wheels.length) return `<section class="fit-wheels"><h3>Mags for this vehicle</h3>
      <p class="ss-note">We don't have bolt pattern (PCD) data for this year yet, so we can't match mags automatically.
      The tire sizes above don't depend on it. <a href="index.html#contact">Ask us</a> to check your wheels.</p></section>`;
    return res.wheels.map(w => {
      const diam = res.configs.length ? res.configs.map(c => c.tire.r) : w.rims.map(r => r.d);
      const { matches, noPcd } = F.wheelMatches(w, magRows, diam);
      const c = CONF[w.confidence] || { label: w.confidence, cls: '' };
      const byD = new Map();
      for (const x of matches) { const d = Number(x.m.diameter); if (!byD.has(d)) byD.set(d, []); byD.get(d).push(x); }
      const pairs = (d) => {
        const sizes = new Set();
        for (const cf of res.configs) { const g = F.recommend(cf, window.CURRENT_TIRE_ROWS || []).groups;
          for (const it of [...g.stock, ...g.close, ...g.plus]) if (it.t && it.t.r === d) sizes.add(it.size); }
        return [...sizes].slice(0, 6);
      };
      const groups = [...byD.keys()].sort((a, b) => a - b).map(d => {
        const list = byD.get(d); const ps = pairs(d);
        return `<div class="fit-group">
          <h4>${d}-inch mags <span>${list.length}</span></h4>
          ${ps.length ? `<p class="fit-help">Pair with: ${ps.map(s => `<a href="shop.html?q=${encodeURIComponent(s)}">${e(s)}</a>`).join(', ')}</p>` : ''}
          <div class="pgrid fit-pgrid">${list.slice(0, 8).map(x => `<div class="fit-magcell">${window.ProductCard.html(x.m, 'mag', {})}
            <p class="fit-checks">${x.checks.map(t => `<span class="ok">✓ ${e(t)}</span>`).join('')}${x.verify.length ? `<span class="chk">Verify: ${e(x.verify.join(', '))}</span>` : ''}</p></div>`).join('')}</div>
          ${list.length > 8 ? `<a class="btn btn-ghost search-more" href="mags.html?q=${encodeURIComponent(d + ' ' + w.holes + 'H')}">See all ${list.length} →</a>` : ''}
        </div>`;
      }).join('');
      return `<section class="fit-wheels" aria-label="Mags that match the bolt pattern">
        <h3>Mags with your bolt pattern</h3>
        <dl class="fit-spec">
          <div><dt>PCD</dt><dd>${e(w.pcd)}</dd></div>
          <div><dt>Centre bore</dt><dd>${w.cb != null ? e(w.cb) + ' mm' : '—'}</dd></div>
          <div><dt>Stock offset</dt><dd>${e(w.etText || '—')}</dd></div>
          <div><dt>Stock wheel</dt><dd>${e(w.rimText || '—')}</dd></div>
          <div><dt>Lug thread</dt><dd>${e(w.thread || '—')}</dd></div>
        </dl>
        <p><span class="fit-src ${c.cls}">Supplementary PCD guide · ${e(c.label)}</span> ${w.gen ? `<span class="fit-src">${e(w.gen)} · ${e(w.years)}</span>` : ''}</p>
        <p class="ss-note">These mags have the same bolt pattern and a size that suits your tires. That is not a guaranteed fit: we confirm
          centre bore, offset, brake clearance and lug nuts on your car before installing.${w.notes ? ' Note: ' + e(w.notes) + '.' : ''}</p>
        ${groups || `<p class="ss-note">No mags in our catalog match ${e(w.pcd)} in your wheel sizes right now.</p>`}
        ${noPcd.length ? `<p class="fit-help">${noPcd.length} more mag listing${noPcd.length === 1 ? '' : 's'} with ${w.holes} holes have no PCD on record yet — <a href="index.html#contact">ask us</a>.</p>` : ''}
      </section>`;
    }).join('');
  }

  function ownSizeForm(prefill) {
    return `<form class="fit-own" id="fit-own" action="search.html" method="get">
      <label><span>Your current tire size (printed on the sidewall)</span>
        <input name="size" placeholder="e.g. 175/65R14" value="${e(prefill || '')}" pattern="\\s*\\d{3}\\s*/\\s*\\d{2}\\s*[Zz]?[Rr]\\s*\\d{2}.*" required></label>
      <button class="btn btn-ghost" type="submit">Show close sizes</button>
    </form>`;
  }

  function render(root, sel, rows) {
    let body = '';
    if (sel.partial) {
      const yr = sel.year ? '&year=' + sel.year : '';
      body = `<h2 class="fit-title">${e(sel.query)}</h2>
        <p class="ss-note is-warn"><b>No exact match.</b> We have no record for a model called “${e(sel.partial)}”${sel.year ? ' for ' + sel.year : ''}, so we can't show its stock tire size.</p>
        <p>Models with a similar name in our records — <b>these are different vehicles</b>; open one only if it is your car:</p>
        <div class="ss-chips">${sel.candidates.map(c => `<a class="ss-chip" href="search.html?make=${encodeURIComponent(c.make)}&model=${encodeURIComponent(c.model)}${yr}">${e(c.make + ' ' + c.model)}${c.span ? ` (${c.span[0]}–${c.span[1]})` : ''}</a>`).join('')}</div>`;
      sel = { make: sel.make || '' };
    } else if (sel.size) {
      const t = F.parseSize(sel.size);
      body = t
        ? `<h2 class="fit-title">Close sizes for ${e(t.size)}</h2>
           <p class="ss-note">Based on the size you entered, not on a vehicle record. Wheel (mags) matching needs your car's bolt pattern — search your vehicle above.</p>
           ${tireBlock({ tire: t, from: 'own' }, rows.tire, 0)}`
        : `<p class="ss-note is-warn">“${e(sel.size)}” isn't a tire size we can read. Use the format on the sidewall, e.g. 175/65R14.</p>`;
    } else if (sel.make && sel.model) {
      const res = F.lookup(sel.make, sel.model, sel.year);
      const name = `${sel.make} ${sel.model}${sel.year ? ' ' + sel.year : ''}`;
      if (res.status === 'no-vehicle') {
        body = `<p class="ss-note is-warn">We have no fitment record for ${e(name)} yet.</p>`;
      } else if (res.status === 'need-year') {
        const ys = []; if (res.span) for (let y = res.span[1]; y >= res.span[0]; y--) ys.push(y);
        body = `<h2 class="fit-title">${e(name)}</h2><p>Which year is your car?</p>
          <div class="ss-chips">${ys.map(y => `<a class="ss-chip" href="search.html?make=${encodeURIComponent(sel.make)}&model=${encodeURIComponent(sel.model)}&year=${y}">${y}</a>`).join('')}</div>
          ${ys.length ? '' : '<p class="ss-note">Our records for this model have no year. Enter your tire size below instead.</p>'}`;
      } else if (res.status === 'needs-verification') {
        body = `<h2 class="fit-title">${e(name)}</h2>
          <p class="ss-note is-warn">We don't have a verified stock tire size for ${e(name)}, so we won't guess one.
            ${res.span ? `Our reference covers the ${e(sel.make)} ${e(sel.model)} for ${res.span[0]}–${res.span[1]}.` : ''}
            Check the size printed on your current tire and enter it below, or <a href="index.html#contact">message us</a>.</p>`;
      } else {
        body = `<h2 class="fit-title">${e(name)}</h2>
          ${res.messages.map(m => `<p class="ss-note">${e(m)}</p>`).join('')}
          ${res.conflicts.map(m => `<p class="ss-note is-warn"><b>Records disagree:</b> ${e(m)}</p>`).join('')}
          ${res.configs.some(c => c.from === 'supplement') ? `<p class="ss-note">Our main research file has no record for ${e(String(sel.year))}; this stock size comes from our supplementary PCD guide. Confirm it against the size printed on your tire.</p>` : ''}
          ${res.configs.length > 1 ? `<p class="fit-help">This vehicle came with ${res.configs.length} stock sizes depending on variant. Pick the one printed on your tire.</p>` : ''}
          ${res.configs.map((c, i) => tireBlock(c, rows.tire, i)).join('')}
          ${wheelBlock(res, rows.mag)}`;
      }
      if (res.context.length && res.status !== 'no-vehicle') body += `<details class="fit-context"><summary>Other sizes we've seen on this model (not confirmed for your year)</summary><ul>
        ${res.context.map(c => `<li>${e(c.sizes.join(', '))} — ${e(SOURCE[c.kind] || c.label)}${c.url ? ` · <a href="${e(c.url)}" target="_blank" rel="noopener">source</a>` : ''}</li>`).join('')}</ul></details>`;
    }
    const formHtml = `<div data-fit-form>${form(sel)}</div>`;
    if (body && !sel.size) body += ownSizeForm('');
    root.innerHTML = `<section class="fit-panel">
      <div class="fit-head"><h2>Find tires by vehicle</h2><p>We start from your car's original tire size and show the closest sizes we actually sell.</p></div>
      ${formHtml}${body ? `<div class="fit-result">${body}</div>` : ownSizeForm('')}
      <p class="fit-foot">Stock sizes come from DubShop's research file (official Philippine brochures where available), with our PCD guide filling gaps.
        Overall diameter = rim × 25.4 + 2 × width × aspect ÷ 100. Prices are as listed; stock is confirmed when you message us.</p>
    </section>`;
    wireForm(root);
  }

  function selection() {
    const size = (params.get('size') || '').trim().slice(0, 40);
    if (size) return { size };
    if (params.get('make')) return { make: params.get('make'), model: params.get('model') || '', year: +params.get('year') || null };
    const q = (params.get('q') || '').trim();
    const p = q ? F.parseQuery(q) : null;
    return p ? (p.partial ? { partial: p.partial, make: p.make, year: p.year, candidates: p.candidates, query: q } : { make: p.make, model: p.model, year: p.year }) : null;
  }

  document.addEventListener('dub:rows', (ev) => {
    const root = document.getElementById('fitment-root');
    if (!root || !F) return;
    const sel = selection();
    const q = (params.get('q') || '').trim();
    if (q && !sel) { root.innerHTML = ''; return; }            // ordinary product search: keep the page as it was
    render(root, sel || {}, ev.detail);
    window.__fitShown = !!(sel && (sel.make || sel.size || sel.partial));
  });
})();
