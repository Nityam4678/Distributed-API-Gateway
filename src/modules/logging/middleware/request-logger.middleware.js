const logger = require('../../../config/logger');
const env = require('../../../config/env');
const { canonicalRoute } = require('../../monitoring/route-label');
const { recordLogEntry } = require('../services/log.service');
const { traceForRequest } = require('../../telemetry/request');

const maxPendingWrites = 64;
const quietRoutes = new Set(['/metrics', '/health', ...['observability', 'health', 'metrics'].map((path) => `${env.apiPrefix}/${path}`)]);
let pendingWrites = 0;

function requestLoggerMiddleware(req, res, next) {
  const startedAt = req.requestStartedAt ?? process.hrtime.bigint();
  const route = req.observedRoute ?? canonicalRoute(req.originalUrl);
  if (quietRoutes.has(route)) return next();

  function persist(aborted) {
    const trace = traceForRequest(req);
    if (aborted && !trace.traceId) return;
    const duration = Number((Number(process.hrtime.bigint() - startedAt) / 1_000_000).toFixed(3));
    const entry = {
      level: 'http', type: 'request', message: `${req.method} ${route}`, method: req.method,
      url: route, route, observedRoute: route, status: aborted && !res.headersSent ? null : res.statusCode,
      latencyMs: duration, responseTimeMs: duration, timestamp: new Date(), requestId: req.requestId,
      instance: env.instanceName, cacheHit: req.observedCacheHit === true, cacheStatus: req.observedCacheStatus,
      upstreamAttempted: req.observedUpstreamAttempt === true, ...trace
    };
    logger.info(entry.message, { requestId: entry.requestId, status: entry.status, latencyMs: duration });
    if (pendingWrites >= maxPendingWrites) return;
    pendingWrites++;
    void recordLogEntry(entry).catch(() => logger.warn('Failed to persist request log', { requestId: entry.requestId }))
      .finally(() => { pendingWrites--; });
  }

  res.once('finish', () => persist(false));
  res.once('close', () => { if (!res.writableFinished) persist(true); });
  return next();
}

module.exports = requestLoggerMiddleware;
