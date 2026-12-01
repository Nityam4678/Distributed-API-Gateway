const morgan = require('morgan');
const logger = require('../../../config/logger');
const env = require('../../../config/env');
const { canonicalRoute } = require('../../monitoring/route-label');
const { recordLogEntry } = require('../services/log.service');
const { traceForRequest } = require('../../telemetry/request');

morgan.token('request-id', (req) => req.requestId || req.id || '-');
morgan.token('user', (req) => req.gatewayAuth?.subject || req.auth?.userId || req.user?.email || '-');
morgan.token('timestamp', () => new Date().toISOString());

const requestLineFormat = ':request-id :method :url :status :response-time ms';

const requestLogger = morgan(requestLineFormat, {
  stream: {
    write(message) {
      logger.info(message.trim(), { source: 'morgan' });
    }
  }
}); 
// This function creates the document that will be stored in MongoDB.
function buildRequestLogEntry(req, res, aborted) {
  const elapsedNs = process.hrtime.bigint() - req.requestStartedAt;
  const elapsedMs = Number(elapsedNs) / 1000000;

  return {
    level: 'http',
    type: 'request',
    message: `${req.method} ${req.originalUrl}`,
    ip: req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || null,
    method: req.method,
    url: req.originalUrl,
    status: aborted && !res.headersSent ? null : res.statusCode,
    latencyMs: Number.isFinite(elapsedMs) ? Number(elapsedMs.toFixed(3)) : null,
    responseTimeMs: Number.isFinite(elapsedMs) ? Number(elapsedMs.toFixed(3)) : null,
    user: req.gatewayAuth?.subject || req.auth?.userId || req.user?.email || null,
    timestamp: new Date(),
    requestId: req.requestId || req.id || null,
    route: req.route?.path || req.baseUrl || null,
    service: req.headers['x-gateway-service'] || null,
    observedRoute: req.observedRoute,
    instance: env.instanceName,
    cacheHit: req.observedCacheHit === true,
    cacheStatus: req.observedCacheStatus,
    ...traceForRequest(req),
    upstreamAttempted: req.observedUpstreamAttempt === true,
    meta: {
      contentLength: res.getHeader('content-length') || null,
      userAgent: req.get('user-agent') || null
    }
  };
}
// This middleware executes for every request.
function requestLoggerMiddleware(req, res, next) {
  req.requestStartedAt = process.hrtime.bigint();
  requestLogger(req, res, () => {});

  req.observedRoute ??= canonicalRoute(req.originalUrl);
  if (req.observedRoute === env.apiPrefix + '/observability') return next();

  function persist(aborted) {
    const entry = buildRequestLogEntry(req, res, aborted);
    if (aborted && !entry.traceId) return;

    void recordLogEntry(entry).catch((error) => {
      logger.error('Failed to persist request log', { err: error, requestId: entry.requestId });
    });
  }
  res.once('finish', () => persist(false));
  res.once('close', () => { if (!res.writableFinished) persist(true); });

  return next();
}

module.exports = requestLoggerMiddleware;