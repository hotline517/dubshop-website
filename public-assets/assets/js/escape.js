/* escape.js — the one HTML-escaping helper for the whole site.
   Use escHtml() for every value placed inside an HTML template string,
   both in text and inside attribute values. It turns <, >, &, " and '
   into entities, so a product name like  Kenzo <b>"18"</b>  shows as
   typed and can never become markup or script. */
(function () {
  const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  window.escHtml = (v) => (v == null ? '' : String(v).replace(/[&<>"']/g, (c) => MAP[c]));

  // Peso amounts: whole numbers as ₱34,400; amounts with centavos always show 2 digits (₱35,999.50).
  window.formatPeso = (v) => {
    if (v == null || v === '') return '';
    const n = Number(v);
    if (!Number.isFinite(n)) return '';
    const cents = Math.round(n * 100) % 100 !== 0;
    return '₱' + n.toLocaleString('en-PH', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: 2 });
  };
})();
