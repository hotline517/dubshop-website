/* fitment.js — vehicle fitment search: stock tire size -> close alternatives -> DubShop products.

   Data: window.DUB_FITMENT (fitment-data.js, generated from the two spreadsheets).
   - research   = main reference. Its stock tire sizes are the baseline whenever it has a record for
                  the searched year.
   - supplement = PCD guide. Used only to fill what the research file lacks (a year it does not
                  cover; PCD / centre bore / offset / thread). Shown with its own label.
   Rules: nothing is invented; a missing stock size is reported as "needs verification";
   every disagreement between records is listed, never resolved silently.

   Tire alternatives depend only on the stock tire size (overall diameter):
       Overall diameter (mm) = rim(in) x 25.4 + 2 x width(mm) x aspect / 100
   Wheel (mags) suggestions are separate and use PCD, centre bore and offset when known. */
(function () {
  'use strict';
  const D = window.DUB_FITMENT || { research: [], supplementCols: [], supplementRows: [], sources: [] };
  if (!D.supplement) D.supplement = (D.supplementRows || []).map(v => Object.fromEntries(D.supplementCols.map((c, i) => [c, v[i]])));
  const compact = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const CLOSE_PCT = 3;            // stock-like / plus-size window (± % of stock diameter)
  const CUR_YEAR = new Date().getFullYear();

  // ---------- tire maths ----------
  const SIZE_RE = /(\d{3})\s*\/\s*(\d{2})\s*Z?R\s*(\d{2})/i;
  function parseSize(s) {
    const m = SIZE_RE.exec(String(s || ''));
    return m ? { w: +m[1], a: +m[2], r: +m[3], size: `${m[1]}/${m[2]}R${m[3]}` } : null;
  }
  const od = (t) => t.r * 25.4 + 2 * t.w * t.a / 100;
  const pct = (alt, base) => (od(alt) - od(base)) / od(base) * 100;
  const fmtPct = (p) => `${p > 0 ? '+' : p < 0 ? '−' : '±'}${Math.abs(p).toFixed(1)}%`;

  // ---------- vehicle lists ----------
  const allRows = () => D.research.concat(D.supplement);
  function makes() {
    return [...new Set(allRows().map(r => r.make))].sort();
  }
  // A spreadsheet cell can name several models that share one record, e.g. "X70 / Dashing" or
  // "Mirage / Mirage G4". Each name is offered on its own and matches that record.
  const names = (r) => String(r.model).split(/\s*\/\s*/).map(x => x.trim()).filter(Boolean);
  function models(make) {
    return [...new Set(allRows().filter(r => compact(r.make) === compact(make)).flatMap(names))].sort((a, b) => a.localeCompare(b));
  }
  const sameModel = (r, make, model) => compact(r.make) === compact(make) && names(r).some(n => compact(n) === compact(model));
  const inYears = (r, y) => r.yearFrom != null && y >= r.yearFrom && y <= (r.yearTo == null ? CUR_YEAR : r.yearTo);

  // year range we have any dated record for (for the picker and for "we cover X–Y")
  function yearSpan(make, model) {
    const ys = [];
    for (const r of allRows()) if (sameModel(r, make, model) && r.yearFrom != null) ys.push(r.yearFrom, r.yearTo == null ? CUR_YEAR : r.yearTo);
    return ys.length ? [Math.min(...ys), Math.max(...ys)] : null;
  }

  // free text: "toyota vios 2005", "montero sport 2015", "vios 05"
  function parseQuery(text) {
    const raw = String(text || '');
    const c = compact(raw);
    if (!c) return null;
    let year = null;
    const y4 = raw.match(/\b(19[5-9]\d|20[0-4]\d)\b/);
    if (y4) year = +y4[1];
    let best = null;
    for (const mk of makes()) for (const md of models(mk)) {
      const key = compact(md);
      const first = compact(String(md).split(/[\s/(-]+/)[0]);       // "Corolla" finds "Corolla Altis"
      const full = key.length >= 3 && c.includes(key);
      const part = !full && first.length >= 4 && c.includes(first);
      if (!full && !part) continue;
      const makeHit = c.includes(compact(mk));
      const score = (full ? key.length + 50 : first.length) + (makeHit ? 100 : 0);
      if (!best || score > best.score) best = { make: mk, model: md, score, partial: !full ? first : null };
    }
    if (!best) return null;
    if (best.partial) {
      // no model with exactly this name: list the models that share the word, never pick one for the customer
      const word = best.partial, makeWanted = makes().find(mk => c.includes(compact(mk)));
      const candidates = [];
      for (const mk of makes()) {
        if (makeWanted && mk !== makeWanted) continue;
        for (const md of models(mk)) if (compact(String(md).split(/[\s/(-]+/)[0]) === word) candidates.push({ make: mk, model: md, span: yearSpan(mk, md) });
      }
      return { partial: word, make: makeWanted || null, year, candidates };
    }
    return { make: best.make, model: best.model, year };
  }

  // ---------- lookup: stock tire baseline + wheel specs + conflicts ----------
  function lookup(make, model, year) {
    const res = { make, model, year, configs: [], wheels: [], context: [], conflicts: [], status: 'ok', messages: [] };
    const R = D.research.filter(r => sameModel(r, make, model));
    const S = D.supplement.filter(r => sameModel(r, make, model));
    if (!R.length && !S.length) { res.status = 'no-vehicle'; return res; }
    if (!year) { res.status = 'need-year'; res.span = yearSpan(make, model); return res; }

    const rYear = R.filter(r => inYears(r, year));
    const rUndated = R.filter(r => r.yearFrom == null);
    const sYear = S.filter(r => inYears(r, year));
    const official = rYear.filter(r => r.sourceClass === 'official');
    const baseRows = official.length ? official : rYear;        // research rows for this year (official first)

    const add = (t, from, extra) => {
      if (t.unparsed) return;
      res.configs.push(Object.assign({ tire: t, from }, extra));
    };
    if (baseRows.length) {
      for (const r of baseRows) for (const t of r.tires) add(t, 'research', {
        variant: r.variant, wheel: r.wheel, sourceClass: r.sourceClass, sourceLabel: r.sourceLabel,
        url: r.url, note: r.notes, row: r.row, yearText: r.yearText });
    } else if (sYear.length) {
      for (const g of sYear) for (const t of g.tires) {
        const rim = g.rims.find(x => x.d === t.r);
        add(t, 'supplement', { variant: t.note || null, gen: g.gen, years: `${g.yearFrom}–${g.yearTo}`,
          wheel: rim ? `${rim.d}x${rim.w}` : null, confidence: g.confidence, row: g.row });
      }
    }
    // the same size listed twice (two variants / two overlapping generations) -> one config, variants merged
    const seen = new Map();
    res.configs = res.configs.filter(cf => {
      const k = compact(cf.tire.size);
      if (seen.has(k)) { const o = seen.get(k); if (cf.variant && o.variant !== cf.variant) o.variant = [o.variant, cf.variant].filter(Boolean).join(' / '); return false; }
      seen.set(k, cf); return true;
    });

    if (!res.configs.length) {
      res.status = 'needs-verification';
      res.span = yearSpan(make, model);
    }

    // wheel specs: from the supplementary guide only (the research file has none)
    res.wheels = sYear.map(g => ({ gen: g.gen, years: `${g.yearFrom}–${g.yearTo}`, pcd: g.pcd, holes: g.holes, pcdMm: g.pcdMm,
      cb: g.cb, et: g.et, etText: g.etText, thread: g.thread, rims: g.rims, rimText: g.rimText,
      confidence: g.confidence, notes: g.notes, row: g.row }));
    // overlapping generations with the same bolt pattern and hub -> one wheel spec, offset range widened
    if (res.wheels.length > 1 && res.wheels.every(w => w.pcd === res.wheels[0].pcd && w.cb === res.wheels[0].cb)) {
      const ets = res.wheels.flatMap(w => w.et || []);
      const w0 = Object.assign({}, res.wheels[0], {
        gen: res.wheels.map(w => w.gen).filter(Boolean).join(' / '), years: res.wheels.map(w => w.years).join(' / '),
        et: ets.length ? [Math.min(...ets), Math.max(...ets)] : null,
        rims: res.wheels.flatMap(w => w.rims),
        confidence: res.wheels.some(w => /verify/i.test(w.confidence || '')) ? res.wheels.find(w => /verify/i.test(w.confidence || '')).confidence : res.wheels[0].confidence });
      w0.etText = w0.et ? (w0.et[0] === w0.et[1] ? `ET${w0.et[0]}` : `ET${w0.et[0]}–${w0.et[1]}`) : null;
      res.wheels = [w0];
    }
    if (sYear.length > 1) res.messages.push(`${year} falls in two generations in our reference (${sYear.map(g => `${g.gen || 'unnamed'} ${g.yearFrom}–${g.yearTo}`).join(' and ')}). Check which one your car is — the sizes of both are shown.`);

    // other records for this model that are NOT the baseline: shown for context, never used as stock
    for (const r of rUndated) res.context.push({ kind: r.sourceClass, sizes: r.tires.map(t => t.size), variant: r.variant,
      note: r.notes, label: r.sourceLabel, url: r.url, row: r.row, yearText: r.yearText });

    // ---- conflicts (shown, not resolved) ----
    const baseSet = new Set(res.configs.map(c => compact(c.tire.size)));
    if (baseRows.length && sYear.length) {
      const supSizes = [...new Set(sYear.flatMap(g => g.tires.map(t => t.size)))];
      const onlySup = supSizes.filter(s => !baseSet.has(compact(s)));
      const onlyRes = [...baseSet].filter(k => !supSizes.some(s => compact(s) === k));
      if (onlySup.length || onlyRes.length) res.conflicts.push(
        `The main research file lists ${res.configs.map(c => c.tire.size).join(', ')} for ${year}; the supplementary PCD guide lists ${supSizes.join(', ')} for this generation. The research file is used; please confirm on the car.`);
    }
    for (const r of rUndated.filter(r => r.sourceClass === 'fleet')) {
      const diff = r.tires.filter(t => !baseSet.has(compact(t.size)));
      if (diff.length && res.configs.length) res.conflicts.push(
        `A government fleet record (year not stated) lists ${diff.map(t => t.size).join(', ')} for the ${make} ${model}, which is not the stock size shown here for ${year}. It may be a different year or variant.`);
    }
    for (const r of rYear.filter(r => r.sourceClass === 'fleet' && baseRows !== rYear)) {
      const diff = r.tires.filter(t => !baseSet.has(compact(t.size)));
      if (diff.length) res.conflicts.push(`A government fleet record for ${r.yearText} lists ${diff.map(t => t.size).join(', ')}.`);
    }
    if (res.configs.some(c => c.from === 'research') && baseRows.some(r => /confirm|verify|check/i.test(r.notes || '')))
      res.messages.push('The source lists these sizes but the exact trim for each size still has to be confirmed in the brochure. Check the size printed on your current tire.');
    return res;
  }

  // ---------- tire recommendations against the catalog ----------
  function recommend(cfg, tireRows) {
    const base = cfg.tire;
    const groups = { stock: [], close: [], plus: [] };
    if (base.commercial || base.a == null) {          // e.g. 195R14C: no aspect ratio printed -> exact size only
      const exact = tireRows.filter(r => compact(r.size) === compact(base.size));
      if (exact.length) groups.stock.push({ size: base.size, diff: 0, products: exact });
      return { base, groups, exactOnly: true };
    }
    const bySize = new Map();
    for (const r of tireRows) {
      const s = parseSize(r.size); if (!s) continue;
      if (!bySize.has(s.size)) bySize.set(s.size, { t: s, products: [] });
      bySize.get(s.size).products.push(r);
    }
    for (const { t, products } of bySize.values()) {
      const diff = pct(t, base);
      const sameSize = t.w === base.w && t.a === base.a && t.r === base.r;
      const item = { size: t.size, t, diff, products: products.slice().sort((a, b) => (a.price ?? 1e12) - (b.price ?? 1e12)) };
      if (sameSize) groups.stock.push(item);
      else if (Math.abs(diff) > CLOSE_PCT) continue;
      else if (t.r === base.r && t.w >= base.w - 10 && t.w <= base.w + 20) groups.close.push(item);
      else if ((t.r === base.r + 1 || t.r === base.r + 2) && t.w >= base.w - 10 && t.w <= base.w + 30) groups.plus.push(item);
    }
    for (const k of ['close', 'plus']) groups[k].sort((a, b) => Math.abs(a.diff) - Math.abs(b.diff));
    return { base, groups, exactOnly: false };
  }

  function tireWarnings(item, base, cfg) {
    const w = [];
    if (Math.abs(item.diff) >= 1) {
      const real = 100 * (1 + item.diff / 100);
      w.push(`Speedometer: at an indicated 100 km/h you would be doing about ${real.toFixed(0)} km/h.`);
    }
    if (item.t && item.t.w > base.w) w.push(`${item.t.w - base.w} mm wider than stock: make sure your rim width suits this tire and it clears the fender and suspension at full lock.`);
    if (item.t && item.t.w < base.w) w.push(`${base.w - item.t.w} mm narrower than stock.`);
    if (item.t && item.t.r > base.r) w.push(`Needs ${item.t.r}-inch wheels (your stock wheels are ${base.r}-inch).`);
    w.push(base.load ? `Choose load index ${base.load} or higher and speed rating ${base.speed} or higher (your stock rating).`
      : 'Choose a load index and speed rating equal to or higher than the ones printed on your current tire.');
    return w;
  }

  // ---------- wheels (mags) ----------
  function magPcds(m) {
    return String(m.pcd || '').split('/').map(x => parseFloat(x)).filter(x => !isNaN(x));
  }
  const num = (v) => { const n = parseFloat(String(v ?? '').replace('+', '')); return isNaN(n) ? null : n; };

  function wheelMatches(w, magRows, stockDiameters) {
    const minD = Math.min(...stockDiameters), maxD = Math.max(...stockDiameters) + 2;
    const out = [], noPcd = [];
    for (const m of magRows) {
      const d = Number(m.diameter);
      if (!(d >= minD && d <= maxD)) continue;
      if (!(m.holes || []).includes(w.holes)) continue;
      const pcds = magPcds(m);
      if (!pcds.length) { noPcd.push(m); continue; }
      if (!pcds.some(p => Math.abs(p - w.pcdMm) < 0.15)) continue;
      const checks = [], verify = [];
      const cb = num(m.cb);
      if (cb != null && w.cb != null) {
        if (cb < w.cb - 0.05) continue;                                   // bore too small: cannot mount
        if (cb > w.cb + 0.05) checks.push(`Centre bore ${cb} mm is larger than the hub (${w.cb} mm): use a hub-centric ring.`);
        else checks.push(`Centre bore ${cb} mm matches.`);
      } else verify.push('centre bore');
      const off = num(m.offset);
      if (off != null && w.et) {
        const [lo, hi] = w.et;
        if (off >= lo - 7 && off <= hi + 7) checks.push(`Offset ET${off > 0 ? '+' : ''}${off} is close to stock (${w.etText}).`);
        else verify.push(`offset (ET${off > 0 ? '+' : ''}${off} vs stock ${w.etText} — may need spacers or rub)`);
      } else verify.push('offset');
      out.push({ m, checks, verify });
    }
    out.sort((a, b) => a.verify.length - b.verify.length || Number(a.m.diameter) - Number(b.m.diameter));
    return { matches: out, noPcd };
  }

  window.Fitment = { makes, models, yearSpan, parseQuery, lookup, recommend, tireWarnings, wheelMatches, parseSize, od, pct, fmtPct, CLOSE_PCT, data: D };
})();
