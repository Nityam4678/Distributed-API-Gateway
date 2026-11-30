const { observeRequest } = require('../metrics');
const { canonicalRoute } = require('../route-label');

function monitoringMiddleware(req, res, next) {
  const startedAt = process.hrtime.bigint();
  const route = canonicalRoute(req.originalUrl);
  req.observedRoute = route;

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
    observeRequest({
      method: req.method,
      route,
      statusCode: res.statusCode,
      latencyMs: Number(durationMs.toFixed(3))
    });
  });

  return next();
}

module.exports = monitoringMiddleware;
