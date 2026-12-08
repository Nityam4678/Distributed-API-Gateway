const { observeRequest } = require('../metrics');
const { canonicalRoute } = require('../route-label');
const { markMonitored, finishRequest } = require('../../telemetry/request');

function monitoringMiddleware(req, res, next) {
  const startedAt = process.hrtime.bigint();
  req.requestStartedAt = startedAt;
  const route = canonicalRoute(req.originalUrl);
  req.observedRoute = route;
  markMonitored(req);

  res.on('finish', () => {
    finishRequest(req, res);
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
