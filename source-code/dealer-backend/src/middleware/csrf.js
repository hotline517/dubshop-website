// Cross-site request protection for state-changing requests.
// The admin pages send a custom header on every write. A custom header
// cannot be added by a plain HTML form on another site, and adding it from
// another site's script forces a CORS preflight, which our CORS allow-list
// rejects. So a request without it did not come from our own admin pages.
export function requireAdminHeader(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('X-DubShop-Admin') !== '1') return res.status(403).json({ error: 'Forbidden.' });
  next();
}
