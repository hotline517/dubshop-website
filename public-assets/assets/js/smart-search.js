/* smart-search.js — DubShop product search for everyday customers.
   Understands sizes (17, R17, 17", 17 inch, 205/55R16, 205 55 16, 31x10.5-15),
   product types in English and Filipino (mags, rims, gulong, tires, "lang" = only),
   vehicle names and nicknames, and vehicle classes (pang SUV, pang pickup, ...).

   Honesty rules built in:
   - A size number is matched against the product's real rim diameter / tire size,
     never against prices, product codes or random numbers in a name.
   - A vehicle only matches products whose own data lists it (fits / vehicle /
     admin keywords). Nothing is inferred. When no product lists that vehicle,
     the result carries a note saying so instead of guessing.
   - Vehicle classes (SUV, pickup, sedan...) match tire TYPES made for them
     (e.g. All-Terrain) and 4x4 parts whose listed vehicles are of that class.

   Pure functions, no network, no HTML: callers escape everything they render. */
(function () {
  'use strict';

  const norm = (s) => (s == null ? '' : String(s)).toLowerCase()
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[″″]/g, '"').replace(/[^a-z0-9./"\-x ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const compact = (s) => norm(s).replace(/[^a-z0-9]/g, '');

  // ---------- vocabulary ----------
  const TYPE_WORDS = {
    wheel: ['mags', 'mag', 'magwheel', 'magwheels', 'rim', 'rims', 'wheel', 'wheels', 'alloy', 'alloys', 'aro'],
    tire: ['tire', 'tires', 'tyre', 'tyres', 'gulong', 'goma', 'gomang'],
    part: ['parts', 'part', 'accessory', 'accessories', 'piyesa', 'pyesa'],
  };
  const ONLY_WORDS = ['lang', 'only', 'lamang'];
  const STOCK_WORDS = ['stock', 'oem', 'original', 'orig', 'factory', 'standard'];
  const FILLER = ['pang', 'para', 'sa', 'ng', 'na', 'ang', 'yung', 'ung', 'ko', 'mo', 'for', 'the', 'a', 'an', 'of',
    'my', 'size', 'sizes', 'sukat', 'inch', 'inches', 'in', 'pulgada', 'with', 'and', 'at', 'ni', 'kay', 'po', 'ba',
    'meron', 'may', 'available', 'price', 'presyo', 'magkano', 'how', 'much', 'car', 'kotse', 'sasakyan', 'auto', 'r', 'up'];

  // vehicle classes -> tire categories made for them, and vehicle names of that class
  const CLASSES = {
    suv:    { words: ['suv', 'suvs', 'crossover'], label: 'SUVs',
              tire: ['Highway / SUV', 'All-Terrain', 'Rugged Terrain', 'Mud-Terrain'] },
    pickup: { words: ['pickup', 'pickups', 'pick-up', 'pick', 'truck', 'trak'], label: 'pickups',
              tire: ['All-Terrain', 'Rugged Terrain', 'Mud-Terrain', 'Highway / SUV'] },
    offroad:{ words: ['4x4', '4wd', 'offroad', 'off-road', 'overland'], label: '4x4 / off-road',
              tire: ['All-Terrain', 'Rugged Terrain', 'Mud-Terrain'] },
    sedan:  { words: ['sedan', 'sedans', 'hatchback', 'hatch', 'family', 'passenger', 'compact'], label: 'sedans and family cars',
              tire: ['Passenger', 'Sport / Passenger', 'Touring'] },
    van:    { words: ['van', 'vans', 'commercial', 'delivery'], label: 'vans and commercial vehicles',
              tire: ['Van / Commercial'] },
  };

  // vehicle nickname -> canonical key, and which class each belongs to.
  // Only used to RECOGNISE what the customer typed and to group 4x4-part fitment
  // that the product data already lists. It never adds fitment to a product.
  const VEHICLES = [
    // pickups
    ['hilux', 'pickup', ['hilux', 'hi-lux', 'conquest', 'revo', 'vigo']], ['ranger', 'pickup', ['ranger', 'wildtrak']],
    ['raptor', 'pickup', ['raptor']], ['d-max', 'pickup', ['dmax', 'd-max', 'd max']], ['navara', 'pickup', ['navara', 'np300', 'frontier']],
    ['triton', 'pickup', ['triton', 'strada']], ['colorado', 'pickup', ['colorado']], ['bt-50', 'pickup', ['bt50', 'bt-50']],
    ['tamaraw', 'pickup', ['tamaraw']],
    // SUVs
    ['fortuner', 'suv', ['fortuner']], ['everest', 'suv', ['everest']], ['montero', 'suv', ['montero', 'pajero']],
    ['mu-x', 'suv', ['mux', 'mu-x', 'mu x']], ['trailblazer', 'suv', ['trailblazer']], ['terra', 'suv', ['terra']],
    ['prado', 'suv', ['prado']], ['land cruiser', 'suv', ['land cruiser', 'landcruiser', 'lc200', 'lc300', 'lc80']],
    ['fj cruiser', 'suv', ['fj cruiser', 'fj']], ['jimny', 'suv', ['jimny']], ['wrangler', 'suv', ['wrangler', 'jeep']],
    ['bronco', 'suv', ['bronco']],
    // vans
    ['commuter', 'van', ['commuter', 'hiace']], ['grandia', 'van', ['grandia']],
    // common cars with no fitment data yet (recognised so we can answer honestly)
    ['vios', 'sedan', ['vios']], ['wigo', 'sedan', ['wigo']], ['city', 'sedan', ['honda city']], ['civic', 'sedan', ['civic']],
    ['corolla', 'sedan', ['corolla', 'altis']], ['mirage', 'sedan', ['mirage', 'g4']], ['almera', 'sedan', ['almera']],
    ['accent', 'sedan', ['accent']], ['innova', 'van', ['innova']], ['avanza', 'van', ['avanza']], ['xpander', 'suv', ['xpander']],
    ['ertiga', 'van', ['ertiga']], ['stargazer', 'van', ['stargazer']], ['raize', 'suv', ['raize']], ['rush', 'suv', ['rush']],
    ['crv', 'suv', ['crv', 'cr-v']], ['brv', 'suv', ['brv', 'br-v']], ['br-v', 'suv', []], ['territory', 'suv', ['territory']],
    ['l300', 'van', ['l300']], ['urvan', 'van', ['urvan']], ['starex', 'van', ['starex']],
  ];
  const vehicleAlias = new Map();
  for (const [key, cls, aliases] of VEHICLES) for (const a of [key, ...aliases]) vehicleAlias.set(compact(a), { key, cls });
  const vehicleClassOf = (name) => {
    const c = compact(name);
    for (const [alias, v] of vehicleAlias) if (alias.length > 2 && c.includes(alias)) return v.cls;
    return null;
  };

  const DIAM_MIN = 12, DIAM_MAX = 26;
  const isDiam = (n) => Number.isInteger(n) && n >= DIAM_MIN && n <= DIAM_MAX;

  // ---------- query parsing ----------
  function parse(raw) {
    const q = { raw: String(raw || '').slice(0, 120), diameters: new Set(), tireSize: null, flotation: null,
      types: new Set(), only: false, stock: false, vehicles: [], classes: new Set(), words: [] };
    let s = norm(q.raw);
    if (!s) return q;

    // full tire size: 205/55R16, 205/55 R16, 205 55 16, 205-55-16, 205/55/16, 205/55ZR16
    s = s.replace(/\b(\d{3})\s*[\/\s-]\s*(\d{2})\s*[\/\s-]?\s*(?:z?r)?\s*[\/\s-]?\s*(\d{2})\s*c?\b/g, (m, w, a, d) => {
      q.tireSize = { width: +w, aspect: +a, diameter: +d }; q.diameters.add(+d); q.types.add('tire'); return ' ';
    });
    // tire size without aspect: 185R14(C)
    s = s.replace(/\b(\d{3})\s*r\s*(\d{2})c?\b/g, (m, w, d) => {
      q.tireSize = { width: +w, aspect: null, diameter: +d }; q.diameters.add(+d); q.types.add('tire'); return ' ';
    });
    // flotation / off-road size: 31x10.5-15, 31x10.50R15, 35/12.5R20
    s = s.replace(/\b(\d{2})\s*[x\/]\s*(\d{1,2}(?:\.\d+)?)\s*-?\s*r?\s*(\d{2})\b/g, (m, h, w, d) => {
      q.flotation = { height: +h, width: +w, diameter: +d }; q.diameters.add(+d); q.types.add('tire'); return ' ';
    });
    // wheel size: 17x8, 17x8.5
    s = s.replace(/\b(\d{2})\s*x\s*(\d{1,2}(?:\.\d+)?)\b/g, (m, d) => {
      if (isDiam(+d)) { q.diameters.add(+d); q.types.add('wheel'); return ' '; } return m;
    });
    // rim diameter: R17, 17", 17in, 17 inch(es), 17-inch
    s = s.replace(/\br\s*(\d{2})\b/g, (m, d) => (isDiam(+d) ? (q.diameters.add(+d), ' ') : m));
    s = s.replace(/\b(\d{2})\s*(?:"|in\b|inch(?:es)?\b|-inch\b|pulgada\b)/g, (m, d) => (isDiam(+d) ? (q.diameters.add(+d), ' ') : m));

    // multi-word vehicle aliases before tokenising (land cruiser, honda city, mu x ...)
    for (const [alias, v] of [...vehicleAlias].sort((a, b) => b[0].length - a[0].length)) {
      const spaced = VEHICLES.find(x => x[0] === v.key)[2].concat(v.key).find(a => compact(a) === alias && /[\s-]/.test(a));
      if (spaced && s.includes(norm(spaced))) { s = s.replace(norm(spaced), ' '); if (!q.vehicles.some(x => x.key === v.key)) q.vehicles.push(v); }
    }
    if (/\bfamily car\b/.test(s)) { q.classes.add('sedan'); s = s.replace(/\bfamily car\b/, ' '); }

    for (let tok of s.split(' ').filter(Boolean)) {
      if (tok.startsWith('pang') && tok.length > 4) tok = tok.slice(4);          // "pangvios", "pang-suv"
      tok = tok.replace(/^-+|-+$/g, '');
      if (!tok) continue;
      const n = Number(tok);
      if (/^\d{2}$/.test(tok) && isDiam(n)) { q.diameters.add(n); continue; }   // bare "17"
      if (ONLY_WORDS.includes(tok)) { q.only = true; continue; }
      if (STOCK_WORDS.includes(tok)) { q.stock = true; continue; }
      const type = Object.keys(TYPE_WORDS).find(t => TYPE_WORDS[t].includes(tok));
      if (type) { q.types.add(type); continue; }
      const cls = Object.keys(CLASSES).find(c => CLASSES[c].words.includes(tok));
      if (cls) { q.classes.add(cls); continue; }
      const v = vehicleAlias.get(compact(tok));
      if (v) { if (!q.vehicles.some(x => x.key === v.key)) q.vehicles.push(v); continue; }
      if (['toyota', 'ford', 'mitsubishi', 'nissan', 'isuzu', 'honda', 'suzuki', 'hyundai', 'chevrolet', 'chevy', 'mazda', 'kia'].includes(tok) && s.split(' ').length > 1) continue; // "Toyota Vios": make is implied by the model
      if (FILLER.includes(tok)) continue;
      q.words.push(compact(tok));
    }
    return q;
  }

  // ---------- product profile ----------
  const profiles = new WeakMap();
  function profile(r, kind) {
    let p = profiles.get(r);
    if (p) return p;
    const name = `${r.brand || ''} ${r.listedUnder || ''} ${r.model || ''}`;
    const fitsList = [].concat(r.fits || [], r.vehicle ? String(r.vehicle).split(/[,;\/]| or /) : [], r.keywords ? String(r.keywords).split(/[,;]/) : []);
    p = {
      kind,
      diameter: null, tire: null, flotation: null,
      name: compact(name), brand: compact(r.brand), model: compact(r.model), id: compact(r.id),
      category: r.category || '',
      fits: fitsList.map(compact).filter(Boolean),
      keywords: compact(r.keywords),
      text: compact(`${name} ${r.finish || ''} ${r.variant || ''} ${r.category || ''} ${r.spec || ''} ${r.size || ''} ${r.vehicle || ''} ${(r.fits || []).join(' ')} ${r.keywords || ''}`),
    };
    if (kind === 'mag') p.diameter = Number(r.diameter) || null;
    if (kind === 'tire') {
      p.diameter = Number(r.diameter) || null;
      const m = /^(\d{3})(?:\/(\d{2}))?z?r(\d{2})/i.exec(String(r.size || ''));
      if (m) p.tire = { width: +m[1], aspect: m[2] ? +m[2] : null, diameter: +m[3] };
      const f = /^(\d{2})\/(\d{1,2}(?:\.\d+)?)r(\d{2})/i.exec(String(r.size || ''));
      if (f) { p.flotation = { height: +f[1], width: +f[2], diameter: +f[3] }; p.diameter = +f[3]; }
    }
    if (kind === 'x4' && r.category === 'Tires') {   // e.g. "Journey Digger 31X10.5 -15"
      const f = /(\d{2})\s*x\s*(\d{1,2}(?:\.\d+)?)\s*-?\s*r?\s*(\d{2})/i.exec(r.model || '');
      if (f) { p.flotation = { height: +f[1], width: +f[2], diameter: +f[3] }; p.diameter = +f[3]; }
    }
    p.isWheel = kind === 'mag';
    p.isTire = kind === 'tire' || (kind === 'x4' && r.category === 'Tires');
    profiles.set(r, p);
    return p;
  }

  const KIND_LABEL = { mag: 'Mags / wheel', tire: 'Tire', x4: '4x4 part' };
  function typeOf(p) { return p.isWheel ? 'wheel' : (p.isTire ? 'tire' : 'part'); }

  // ---------- matching + ranking ----------
  // Returns { score, why[] } or null when the product does not match.
  function score(r, kind, q) {
    const p = profile(r, kind);
    let s = 0; const why = [];
    const t = typeOf(p);

    if (q.types.size && !q.types.has(t)) return null;                 // "mags", "gulong", "mags lang"

    if (q.tireSize) {
      if (!p.isTire || !p.tire) return null;
      const exact = p.tire.width === q.tireSize.width && p.tire.diameter === q.tireSize.diameter &&
        (q.tireSize.aspect == null || p.tire.aspect === q.tireSize.aspect);
      if (!exact) return null;
      s += 100; why.push('exact size');
    } else if (q.flotation) {
      if (!p.flotation) return null;
      const exact = p.flotation.height === q.flotation.height && p.flotation.diameter === q.flotation.diameter;
      if (!exact) return null;
      s += 100; why.push('exact size');
    } else if (q.diameters.size) {
      if (p.diameter == null || !q.diameters.has(p.diameter)) return null;
      s += 60; why.push(`${p.diameter}-inch`);
    }

    if (q.vehicles.length) {
      const hit = q.vehicles.find(v => p.fits.some(f => f.includes(compact(v.key)) ||
        [...vehicleAlias].some(([alias, x]) => x.key === v.key && alias.length > 2 && f.includes(alias))));
      if (!hit) return null;                                         // only listed, verified fitment
      s += 50; why.push(`listed for ${hit.key.replace(/\b\w/g, c => c.toUpperCase())}`);
    }
    if (q.stock) {
      // "stock size" needs a product an admin has explicitly tagged as stock/OEM size
      if (!/stock|oem/.test(p.keywords)) return null;
      s += 20; why.push('stock size listed');
    }

    if (q.classes.size) {
      let ok = false;
      for (const c of q.classes) {
        const cls = CLASSES[c];
        if (p.isTire && kind === 'tire' && cls.tire.includes(p.category)) { ok = true; why.push(`${p.category} tire`); }
        if (kind === 'x4' && p.fits.some(f => { const vc = vehicleClassOf(f); return vc === c || (c === 'offroad' && (vc === 'pickup' || vc === 'suv')); })) { ok = true; why.push(`fits ${cls.label}`); }
        if (kind === 'x4' && c === 'offroad') { ok = true; }        // every 4x4 part is off-road gear
        if (p.keywords && cls.words.some(w => p.keywords.includes(compact(w)))) { ok = true; why.push('tagged ' + cls.label); }
      }
      if (!ok) return null;
      s += 30;
    }

    for (const w of q.words) {
      if (!w) continue;
      if (p.id === w) { s += 80; continue; }
      if (p.model === w || p.brand === w) { s += 40; continue; }
      if (p.name.includes(w)) { s += 25; continue; }
      if (p.keywords.includes(w)) { s += 20; continue; }
      if (p.text.includes(w)) { s += 10; continue; }
      return null;                                                   // every extra word must match something
    }
    if (q.types.size) s += 5;
    return { score: s, why: [...new Set(why)] };
  }

  // Search one catalog. Returns rows ranked best first, each with ._match {score, why, type, typeLabel}.
  function search(rows, kind, raw) {
    const q = typeof raw === 'string' ? parse(raw) : raw;
    const out = [];
    for (const r of rows) {
      const m = score(r, kind, q);
      if (m) out.push({ row: r, ...m });
    }
    out.sort((a, b) => b.score - a.score);
    return out.map(x => Object.assign(x.row, { _match: { score: x.score, why: x.why, type: typeOf(profile(x.row, kind)), typeLabel: KIND_LABEL[kind] } }));
  }

  const isEmpty = (q) => !q.diameters.size && !q.tireSize && !q.flotation && !q.types.size && !q.vehicles.length &&
    !q.classes.size && !q.words.length && !q.stock && !q.only;

  // Plain-language notes about what the search understood and what it could not promise.
  function notes(q, counts) {
    const n = [];
    const sizeTxt = q.tireSize ? `${q.tireSize.width}${q.tireSize.aspect ? '/' + q.tireSize.aspect : ''}R${q.tireSize.diameter}`
      : q.flotation ? `${q.flotation.height}x${q.flotation.width}R${q.flotation.diameter}`
      : q.diameters.size ? [...q.diameters].map(d => `${d}-inch`).join(' or ') : '';
    const typeTxt = q.types.has('wheel') && !q.types.has('tire') ? 'mags' : q.types.has('tire') && !q.types.has('wheel') ? 'tires' : '';
    if (sizeTxt || typeTxt) n.push({ kind: 'info', text: `Showing ${[sizeTxt, typeTxt].filter(Boolean).join(' ') || 'products'}${q.only ? ' only' : ''}.` });
    if (q.vehicles.length && counts.vehicleHits) n.push({ kind: 'info', text: 'Showing products listed as fitting this vehicle. Not every product is tagged by vehicle yet — you can also search by the size printed on your tire\'s sidewall (for example 185/60R15).' });
    for (const v of q.vehicles) {
      if (!counts.vehicleHits) n.push({ kind: 'warn', text: `No product in our list is marked as fitting the ${v.key.replace(/\b\w/g, c => c.toUpperCase())} yet. We don't guess fitment. Search by the size printed on your current tire's sidewall (for example 185/60R15), or contact us and we'll check for you.` });
    }
    if (q.stock && !counts.total) n.push({ kind: 'warn', text: 'We don\'t have stock (factory) sizes listed per vehicle yet. Your stock size is printed on the tire sidewall — search that, e.g. 195/55R16.' });
    for (const c of q.classes) n.push({ kind: 'info', text: c === 'offroad' ? 'Showing off-road tire types and 4x4 parts.' : `Showing tire types made for ${CLASSES[c].label} (${CLASSES[c].tire.join(', ')}) and 4x4 parts listed for ${CLASSES[c].label}. Mags aren't tagged by vehicle type yet — search mags by rim size.` });
    return n;
  }

  // ---------- suggestions ----------
  const COMMON = ['17 inch mags', '16 inch mags', '18 inch mags', '205/55R16', '265/65R17', 'R15 tires', 'pang SUV', 'pang pickup', 'pang sedan', 'All-terrain tires', 'mags lang', 'gulong lang'];
  function suggest(raw, catalogs, limit = 8) {
    const s = norm(raw);
    if (!s) return COMMON.slice(0, limit).map(t => ({ text: t, hint: 'Popular search' }));
    const out = []; const seen = new Set();
    const add = (text, hint) => { const k = text.toLowerCase(); if (!seen.has(k) && out.length < limit) { seen.add(k); out.push({ text, hint }); } };
    const c = compact(s);
    const num = /^r?(\d{1,2})$/.exec(s.replace(/\s|"|inch(es)?/g, ''));
    if (num) {
      const d = +num[1];
      const ds = new Set();
      for (const { rows, kind } of catalogs) for (const r of rows) { const p = profile(r, kind); if (p.diameter && String(p.diameter).startsWith(String(d))) ds.add(p.diameter); }
      for (const dd of [...ds].sort()) { add(`${dd} inch mags`, 'Wheels'); add(`R${dd} tires`, 'Tires'); }
    }
    for (const { rows, kind } of catalogs) {
      for (const r of rows) {
        if (kind === 'tire' && r.size && compact(r.size).startsWith(c)) add(r.size, 'Tire size');
      }
    }
    for (const t of COMMON) if (compact(t).includes(c)) add(t, 'Popular search');
    const brands = new Set();
    for (const { rows } of catalogs) for (const r of rows) if (r.brand && compact(r.brand).startsWith(c)) brands.add(r.brand);
    [...brands].slice(0, 3).forEach(b => add(b, 'Brand'));
    for (const [key, , aliases] of VEHICLES) if ([key, ...aliases].some(a => compact(a).startsWith(c))) add(`pang ${key.replace(/\b\w/g, x => x.toUpperCase())}`, 'Vehicle');
    for (const { rows, kind } of catalogs) for (const r of rows) {
      if (out.length >= limit) break;
      if (r.model && compact(r.model).startsWith(c)) add(`${r.brand} ${r.model}`.trim(), KIND_LABEL[kind]);
    }
    return out;
  }

  window.SmartSearch = { parse, search, score, notes, suggest, isEmpty, profile, KIND_LABEL, normalize: norm };
})();
