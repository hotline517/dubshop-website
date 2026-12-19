/* product-card.js — the one product card used by the Mags, Tires, 4x4 and Search pages.
   Every value is escaped with escHtml (escape.js). Product photos are shown whole
   (object-fit: contain): approved transparent cut-outs sit on a dark studio stage,
   other photos sit on a neutral studio plate. Nothing about the product is altered. */
(function () {
  'use strict';
  const e = (v) => window.escHtml(v);
  const TYPE = { mag: 'Mags / wheel', tire: 'Tire', x4: '4x4 part' };

  function magSize(r) {
    if (typeof window.magSizeLabel === 'function') return window.magSizeLabel(r);
    return r.width ? `${r.diameter}x${r.width}` : `${r.diameter}"`;
  }

  function stockBadge(r) {
    if (!r.liveStatus) return '';
    if (r.liveStatus === 'OUT_OF_STOCK') return '<span class="tm-badge is-out">Out of stock</span>';
    if (r.liveStatus === 'LOW_STOCK') return `<span class="tm-badge is-low">Low stock — ${e(r.liveStock)} left</span>`;
    return '<span class="tm-badge stock">In stock</span>';
  }

  function media(r, alt, zoomAlt) {
    if (!r.img) return '<div class="pcard-media is-missing" data-media aria-hidden="true"></div>';
    const st = window.studioFor ? window.studioFor(r.img) : null;
    if (st) {   // approved studio-lit copy (light studio look)
      return `<div class="pcard-media is-studio" data-media data-zoom-src="${e(r.img)}" data-zoom-alt="${e(zoomAlt)}" role="button" tabindex="0" aria-label="${e('Enlarge photo: ' + zoomAlt)}">
        <img class="product" src="${e(st.sm)}" srcset="${e(st.sm)} ${e(st.smW)}w, ${e(st.lg)} ${e(st.lgW)}w" sizes="(max-width: 600px) 46vw, 280px" width="${e(st.smW)}" height="${e(st.smW)}" data-orig="${e(r.img)}" alt="${e(alt)}" loading="lazy" decoding="async">
      </div>`;
    }
    const cut = window.cutoutFor ? window.cutoutFor(r.img) : null;
    if (cut) {
      return `<div class="pcard-media stage is-cutout" data-media data-zoom-src="${e(r.img)}" data-zoom-alt="${e(zoomAlt)}" role="button" tabindex="0" aria-label="${e('Enlarge photo: ' + zoomAlt)}">
        <span class="float"><img class="product" src="${e(cut.sm)}" srcset="${e(cut.sm)} ${e(cut.smW)}w, ${e(cut.lg)} ${e(cut.lgW)}w" sizes="(max-width: 600px) 46vw, 280px" width="${e(cut.smW)}" height="${e(cut.smH)}" data-orig="${e(r.img)}" alt="${e(alt)}" loading="lazy" decoding="async"></span>
      </div>`;
    }
    const src = window.optImg ? window.optImg(r.img) : r.img;
    return `<div class="pcard-media is-photo" data-media data-zoom-src="${e(r.img)}" data-zoom-alt="${e(zoomAlt)}" role="button" tabindex="0" aria-label="${e('Enlarge photo: ' + zoomAlt)}">
      <img class="product" src="${e(src)}" data-orig="${e(r.img)}" alt="${e(alt)}" loading="lazy" decoding="async">
    </div>`;
  }

  function priceHTML(r) {
    if (r.price == null || r.price === '') return '<div class="pcard-price is-ask">Contact for price</div>';
    // No current approved price list yet: every shown price carries this label until admin ticks "Price verified".
    const pc = r.priceVerified === true ? '' : '<span class="price-confirm">For price confirmation</span>';
    return `<div class="pcard-price-wrap"><div class="pcard-price">${e(window.formatPeso(r.price))}</div>${pc}</div>`;
  }

  // opts: { showType: bool, showWhy: bool }
  function html(r, kind, opts = {}) {
    let title, sub, badges, alt, zoomAlt, extra = '', inquire;
    if (kind === 'mag') {
      title = r.model; sub = `${r.brand}${r.listedUnder ? ` (via ${r.listedUnder})` : ''}`;
      badges = [`<span class="tm-badge brand">${e(magSize(r))}</span>`,
        (r.holes || []).length ? `<span class="tm-badge cat">${e(r.holes.join('/'))}H</span>` : '',
        r.finish ? `<span class="tm-badge stock">${e(r.finish)}</span>` : '',
        r.variant ? `<span class="tm-badge">${e(r.variant)}</span>` : ''];
      alt = `${r.brand} ${r.model} mag wheel`; zoomAlt = `${r.model} by ${r.brand}${r.finish ? ', ' + r.finish : ''}`;
      inquire = `data-inquire-mag-id="${e(r.id)}"`;
    } else if (kind === 'tire') {
      title = r.size; sub = `${r.brand} ${r.model}`;
      badges = [r.category ? `<span class="tm-badge cat">${e(r.category)}</span>` : '', stockBadge(r)];
      alt = `${r.brand} ${r.model} tire, ${r.size}`; zoomAlt = `${r.brand} ${r.model}, ${r.size}`;
      inquire = `data-inquire-id="${e(r.id)}"`;
    } else {
      title = r.model; sub = r.brand;
      badges = [r.category ? `<span class="tm-badge cat">${e(r.category)}</span>` : '',
        r.vehicle ? `<span class="tm-badge stock">${e(r.vehicle)}</span>` : ''];
      if (r.spec) extra = `<p class="pcard-spec">${e(r.spec)}</p>`;
      alt = r.model; zoomAlt = `${r.brand} ${r.model}`;
      inquire = `data-inquire-x4-id="${e(r.id)}"`;
    }
    const m = r._match;
    const typeChip = opts.showType ? `<span class="pcard-type">${e(kind === 'x4' && r.category === 'Tires' ? 'Tire (4x4)' : TYPE[kind])}</span>` : '';
    const why = opts.showWhy && m && m.why.length ? `<p class="pcard-why">${e(m.why.join(' · '))}</p>` : '';
    return `
      <article class="pcard" data-kind="${e(kind)}">
        ${media(r, alt, zoomAlt)}
        <div class="pcard-body">
          ${typeChip}
          <h3 class="pcard-title">${e(title)}</h3>
          <p class="pcard-sub">${e(sub)}</p>
          ${extra}
          <div class="tm-badges">${badges.join('')}</div>
          ${why}
          <div class="pcard-foot">
            ${priceHTML(r)}
            <button class="contact-btn" ${inquire}>Details</button>
          </div>
        </div>
      </article>`;
  }

  // keyboard: Enter/Space on a photo opens the enlarged view (image-zoom.js listens for clicks)
  document.addEventListener('keydown', (ev) => {
    const t = ev.target.closest && ev.target.closest('.pcard-media[data-zoom-src]');
    if (t && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); t.click(); }
  });

  window.ProductCard = { html, TYPE };
})();
