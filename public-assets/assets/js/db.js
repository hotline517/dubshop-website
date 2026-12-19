// ============================================================
// Public data layer — reads the catalog and site text from the backend
// (Express + PostgreSQL). If the server can't be reached, or has no
// products yet, the pages fall back to the static catalog files
// (products.js, mags-data.js, x4-data.js) so the site never goes blank.
// Admin writes live in admin.js, not here.
// ============================================================

const DB = (() => {
  const API_BASE = window.SILVERWIND_API_BASE || 'https://silverwind-website.onrender.com';

  const SETTING_DEFAULTS = {
    contact_mobile: '0916-XXX-XXXX',
    contact_landline: '8XXX-XXXX',
    contact_location: 'Philippines — nationwide inquiries welcome.',
    hero_subtitle: "Silverwind sources rims, 4x4 parts, and tires — straight fitment advice, straight pricing, no upselling you into something your ride doesn't need.",
    mags_page_title: 'Shop Rims',
    mags_page_subtitle: 'Rims by size, holes (bolt pattern), and finish — straight from the price list.',
    tire_page_title: 'Shop Tires',
    tire_page_subtitle: 'Every size, every brand, straight from the price list.',
    x4_page_title: '4x4',
    x4_page_subtitle: 'Off-road and overland parts.',
  };

  async function loadKind(kind, fallback) {
    try {
      const res = await fetch(`${API_BASE}/api/catalog/${kind}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (Array.isArray(data) && data.length) return data.filter(isPublic);
      throw new Error('empty catalog');
    } catch {
      return fallback().filter(isPublic);
    }
  }
  // hidden: true = kept in the catalog (and in admin) but not shown to customers
  const isPublic = (r) => r && r.hidden !== true;

  const loadTires = () => loadKind('tire', () => (typeof TIRE_ROWS !== 'undefined' ? TIRE_ROWS : []));
  const loadMags = () => loadKind('mag', () => (typeof MAG_ROWS !== 'undefined' ? MAG_ROWS : []));
  const loadFourXFour = () => loadKind('fourxfour', () => (typeof X4_ROWS !== 'undefined' ? X4_ROWS : []));

  async function loadSettings() {
    try {
      const res = await fetch(`${API_BASE}/api/settings`, { cache: 'no-store' });
      if (!res.ok) return { ...SETTING_DEFAULTS };
      const data = await res.json();
      const set = Object.fromEntries(Object.entries(data).filter(([, v]) => v != null && String(v).trim() !== ''));
      return { ...SETTING_DEFAULTS, ...set };
    } catch { return { ...SETTING_DEFAULTS }; }
  }

  async function enrichWithInventory(rows) {
    const skus = [...new Set(rows.map(r => r.inventorySku).filter(Boolean))];
    if (!skus.length) return rows;
    let live = {};
    try {
      const res = await fetch(`${API_BASE}/api/inventory/public/lookup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ skus })
      });
      if (!res.ok) return rows;
      ({ products: live } = await res.json());
    } catch {
      return rows;
    }
    return rows.map(r => {
      if (!r.inventorySku || !live[r.inventorySku]) return r;
      const item = live[r.inventorySku];
      return { ...r, price: item.price != null ? item.price : r.price, inStock: item.status !== 'OUT_OF_STOCK', liveStock: item.stock, liveStatus: item.status };
    });
  }

  function applySettings(settings, root = document) {
    root.querySelectorAll('[data-setting]').forEach(el => {
      const key = el.dataset.setting;
      if (settings[key] != null) el.textContent = settings[key];
    });
  }

  return { loadTires, loadMags, loadFourXFour, loadSettings, applySettings, enrichWithInventory, SETTING_DEFAULTS };
})();
