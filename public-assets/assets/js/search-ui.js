/* search-ui.js — the search box: suggestions while typing, popular searches,
   a clear button, keyboard support, plain-language notes about what the search
   understood, and ?q= links. Works on any page with an
   <input data-smart-search [data-kind="mag|tire|x4"]>.
   - On Mags/Tires/4x4 pages the input filters that page (its own script listens
     for "input" events); notes are written into #search-notes.
   - Inside a <form data-search-form> (Home, Search page) choosing a suggestion
     submits the form to search.html. */
(function () {
  'use strict';
  const e = (v) => window.escHtml(v);
  const KIND_ROWS = { mag: 'CURRENT_MAG_ROWS', tire: 'CURRENT_TIRE_ROWS', x4: 'CURRENT_X4_ROWS' };
  let catalogsPromise = null;

  // rows available on this page; on Home the catalogs are fetched the first time the box is used
  function catalogs() {
    const list = [];
    for (const [kind, key] of Object.entries(KIND_ROWS)) if (Array.isArray(window[key])) list.push({ kind, rows: window[key] });
    return list;
  }
  function ensureCatalogs() {
    if (catalogs().length || catalogsPromise || typeof DB === 'undefined') return catalogsPromise || Promise.resolve();
    catalogsPromise = Promise.all([DB.loadMags(), DB.loadTires(), DB.loadFourXFour()]).then(([m, t, x]) => {
      window.CURRENT_MAG_ROWS = window.CURRENT_MAG_ROWS || m;
      window.CURRENT_TIRE_ROWS = window.CURRENT_TIRE_ROWS || t;
      window.CURRENT_X4_ROWS = window.CURRENT_X4_ROWS || x;
    }).catch(() => {});
    return catalogsPromise;
  }

  function enhance(input) {
    if (input.dataset.ssReady) return;
    input.dataset.ssReady = '1';
    const kind = input.dataset.kind || '';
    const form = input.closest('form[data-search-form]');
    const id = input.id || ('ss-' + Math.random().toString(36).slice(2, 8));
    input.id = id;

    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('enterkeyhint', 'search');
    input.setAttribute('maxlength', '120');

    const host = input.parentElement;
    host.classList.add('ss-host');
    const clear = document.createElement('button');
    clear.type = 'button'; clear.className = 'ss-clear'; clear.hidden = true;
    clear.setAttribute('aria-label', 'Clear search'); clear.innerHTML = '&times;';
    host.appendChild(clear);
    const box = document.createElement('ul');
    box.className = 'ss-suggest'; box.id = id + '-list'; box.setAttribute('role', 'listbox'); box.hidden = true;
    host.appendChild(box);
    input.setAttribute('aria-controls', box.id);

    let items = []; let active = -1; let timer = null;

    function close() { box.hidden = true; input.setAttribute('aria-expanded', 'false'); active = -1; input.removeAttribute('aria-activedescendant'); }
    function render() {
      items = window.SmartSearch.suggest(input.value, catalogs(), 8);
      if (!items.length) { close(); return; }
      box.innerHTML = items.map((s, i) => `<li role="option" id="${e(id)}-opt-${i}" class="ss-item" data-i="${i}"><span class="ss-text">${e(s.text)}</span><span class="ss-hint">${e(s.hint)}</span></li>`).join('')
        + (input.value.trim() ? '' : '<li class="ss-head" aria-hidden="true">Try sizes, vehicles or everyday words</li>');
      box.hidden = false; input.setAttribute('aria-expanded', 'true');
    }
    function choose(i) {
      const s = items[i]; if (!s) return;
      input.value = s.text; close(); run(true);
    }
    function highlight(i) {
      const opts = box.querySelectorAll('.ss-item');
      opts.forEach(o => o.classList.remove('is-active'));
      active = (i + opts.length) % opts.length;
      opts[active].classList.add('is-active');
      input.setAttribute('aria-activedescendant', opts[active].id);
    }
    function run(submit) {
      clear.hidden = !input.value;
      if (form) { if (submit) form.requestSubmit ? form.requestSubmit() : form.submit(); return; }
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }

    input.addEventListener('focus', () => { ensureCatalogs().then(() => { if (document.activeElement === input) render(); }); });
    input.addEventListener('input', (ev) => {
      clear.hidden = !input.value;
      if (ev.isTrusted) { clearTimeout(timer); timer = setTimeout(render, 90); }
      if (kind) notes(input, kind);
    });
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowDown') { ev.preventDefault(); if (box.hidden) render(); else highlight(active + 1); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); if (!box.hidden) highlight(active - 1); }
      else if (ev.key === 'Enter') { if (!box.hidden && active >= 0) { ev.preventDefault(); choose(active); } else close(); }
      else if (ev.key === 'Escape') { close(); }
    });
    box.addEventListener('mousedown', (ev) => {               // mousedown: before the input loses focus
      const li = ev.target.closest('.ss-item'); if (!li) return;
      ev.preventDefault(); choose(+li.dataset.i);
    });
    clear.addEventListener('click', () => { input.value = ''; run(false); input.focus(); render(); });
    document.addEventListener('click', (ev) => { if (!host.contains(ev.target)) close(); });

    // ?q= from links (Home search, "see all on the Mags page")
    const q = new URLSearchParams(location.search).get('q');
    if (q && !input.value) {
      input.value = q.slice(0, 120); clear.hidden = false;
      if (kind) {
        let tries = 0;
        const wait = setInterval(() => {                         // the page loads its products asynchronously
          if (Array.isArray(window[KIND_ROWS[kind]]) || ++tries > 50) { clearInterval(wait); input.dispatchEvent(new Event('input', { bubbles: true })); }
        }, 100);
      }
    }
  }

  // "What we understood" notes on a catalog page
  function notes(input, kind) {
    const el = document.getElementById('search-notes');
    if (!el || !window.SmartSearch) return;
    const raw = input.value.trim();
    if (!raw) { el.hidden = true; el.innerHTML = ''; return; }
    const rows = window[KIND_ROWS[kind]] || [];
    const q = window.SmartSearch.parse(raw);
    const hits = window.SmartSearch.search(rows, kind, q);
    const list = window.SmartSearch.notes(q, { total: hits.length, vehicleHits: hits.length });
    const other = q.types.size && !q.types.has(kind === 'mag' ? 'wheel' : kind === 'tire' ? 'tire' : 'part') ? ' Those are on another page.' : '';
    el.innerHTML = list.map(n => `<p class="ss-note is-${e(n.kind)}">${e(n.text)}</p>`).join('')
      + `<p class="ss-note"><a href="search.html?q=${encodeURIComponent(raw)}">Search all products for “${e(raw)}” →</a>${e(other)}</p>`;
    el.hidden = false;
  }

  function init() { document.querySelectorAll('input[data-smart-search]').forEach(enhance); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.SearchUI = { enhance, ensureCatalogs };
})();
