const { active } = require('./lease');
const { delayMs, errorsEvery } = require('./config');

function gatewayOffline(instance) { return Boolean(active('gateway-offline', instance)); }

let catalogError;
let catalogCalls = 0;
const pendingDelays = new Map();

function releaseCatalogDelays() {
  const id = active('catalog-latency', 'catalog')?.id;
  for (const [release, leaseId] of pendingDelays) if (leaseId !== id) release();
}

function catalogFault(req, res, next) {
  if (active('catalog-offline', 'catalog')) return res.status(503).json({ message: 'Catalog unavailable' });
  if (req.path === '/health') return next();
  const errors = active('catalog-errors', 'catalog');
  if (errors) {
    if (errors.id !== catalogError) { catalogError = errors.id; catalogCalls = 0; }
    if (++catalogCalls % errorsEvery === 0) return res.status(500).json({ message: 'Catalog upstream error' });
  }
  const lease = active('catalog-latency', 'catalog');
  if (!lease) return next();
  const timer = setTimeout(release, Math.min(delayMs, Math.max(0, lease.expiresAt - Date.now())));
  function cancel() { clearTimeout(timer); pendingDelays.delete(release); }
  function release() {
    cancel();
    res.off('close', cancel);
    next();
  }
  pendingDelays.set(release, lease.id);
  res.once('close', cancel);
}

module.exports = { gatewayOffline, catalogFault, releaseCatalogDelays };
