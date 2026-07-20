const { observeRequest, getInstanceLabel } = require('../metrics');

function monitoringMiddleware(req, res, next) {
  const startedAt = process.hrtime.bigint();
  const instance = getInstanceLabel(req);

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
    const route = req.route?.path || req.baseUrl || req.originalUrl || 'unknown';

    observeRequest({
      method: req.method,
      route,
      statusCode: res.statusCode,
      latencyMs: Number(durationMs.toFixed(3)),
      instance
    });
  });

  return next();
}

module.exports = monitoringMiddleware;