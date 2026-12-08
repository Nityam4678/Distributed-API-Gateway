const { createProxyMiddleware, responseInterceptor, fixRequestBody, errorResponsePlugin } = require('http-proxy-middleware');
const env = require('../../config/env');
const logger = require('../../config/logger');
const { buildSuccessResponse, buildErrorResponse } = require('../../common/http/api-response');
const { setCachedResponse, invalidateCache } = require('../cache');
const { event, markStage, proxyResponse } = require('../../modules/telemetry/request');
const { stampLabResponse, isLabEcho } = require('../../modules/traffic-lab/observations');
const { enabled: chaosEnabled, gateways } = require('../../modules/chaos/config');
const { circuitBreaker, timeoutMs } = require('../../modules/chaos/resilience');

function logProxyFailure({ message, error, service, req, upstreamStatusCode }) {
  const code = typeof error?.code === 'string' && /^[A-Z0-9_]{1,32}$/.test(error.code) ? error.code : undefined;
  logger.error(message, { code, service: service.name, upstreamStatusCode, requestId: req.requestId, method: req.method });
}

function createGatewayProxy(service) {
  const breaker = chaosEnabled && service.name === 'catalog' ? circuitBreaker() : null;
  const attempt = Symbol('catalog attempt');
  const proxy = createProxyMiddleware({
    target: service.target,
    changeOrigin: true,
    ws: true,
    xfwd: true,
    proxyTimeout: 30_000,
    selfHandleResponse: true,
    // Keep the default proxy error response after observing the failure.
    plugins: [errorResponsePlugin],
    on: {
      error(error, req) {
        req[attempt]?.complete(false);
        event(req, 'proxy.failed', 'proxy');
      },
      proxyReq(proxyReq, req, res) {
        event(req, 'proxy.started', 'proxy', { destinationNode: service.name });
        if (req[attempt]) req[attempt].timer = setTimeout(() => {
          req[attempt].complete(false);
          if (!res.headersSent) res.statusCode = 504;
          proxyReq.destroy(Object.assign(new Error('Catalog upstream deadline exceeded'), { code: 'ETIMEDOUT' }));
        }, timeoutMs);
        const echo = service.name === 'catalog' && isLabEcho(req);
        if (echo) proxyReq.removeHeader('authorization');
        for (const header of ['x-gateway-subject', 'x-gateway-role', 'x-gateway-email', 'x-nexus-lab-proof']) {
          proxyReq.removeHeader(header);
        }
        proxyReq.setHeader('x-request-id', req.requestId || req.id);
        proxyReq.setHeader('x-gateway-service', service.name);

        if (req.gatewayAuth && !echo) {
          proxyReq.setHeader('x-gateway-subject', req.gatewayAuth.subject || '');
          proxyReq.setHeader('x-gateway-role', req.gatewayAuth.role || '');
          proxyReq.setHeader('x-gateway-email', req.gatewayAuth.email || '');
        }

        fixRequestBody(proxyReq, req);
      },
      proxyRes: responseInterceptor(async (responseBuffer, proxyRes, req, res) => {
        const upstreamStatusCode = proxyRes.statusCode || 200;
        req[attempt]?.complete(upstreamStatusCode < 500);
        proxyResponse(req, service.name, upstreamStatusCode);
        const contentType = String(proxyRes.headers['content-type'] || '');
        const requestId = req.requestId || req.id;

        try {
          stampLabResponse(req, res);
          if (chaosEnabled && gateways.includes(env.instanceName)) res.setHeader('X-Nexus-Observed-Gateway', env.instanceName);
          res.setHeader('x-request-id', requestId);
          res.setHeader('x-gateway-service', service.name);

          if (!env.gatewayResponseFormat || !contentType.includes('application/json')) {
            return responseBuffer;
          }

          let payload;

          try {
            payload = JSON.parse(responseBuffer.toString('utf8'));
          } catch (parseError) {
            logProxyFailure({
              message: 'Gateway proxy skipped JSON transform (parse failed); returning upstream body',
              error: parseError,
              service,
              req,
              upstreamStatusCode,
            });
            return responseBuffer;
          }

          const cacheControl = String(proxyRes.headers['cache-control'] || '');
          const vary = String(proxyRes.headers.vary || '').toLowerCase().split(',').map((value) => value.trim());
          if (req.cacheContext && upstreamStatusCode >= 200 && upstreamStatusCode < 300 && !proxyRes.headers['set-cookie'] &&
              !/\b(?:private|no-cache|no-store)\b/i.test(cacheControl) && vary.every((value) => !value || value === 'accept-encoding')) {
            try {
              await setCachedResponse(req.cacheContext, {
                statusCode: upstreamStatusCode,
                headers: {
                  'content-type': contentType
                },
                body: payload
              });
            } catch (cacheError) {
              logProxyFailure({
                message: 'Gateway proxy cache write failed; continuing with response transform',
                error: cacheError,
                service,
                req,
                upstreamStatusCode,
              });
            }
          }

          if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
            try {
              await invalidateCache({
                serviceName: service.name,
                userId: req.gatewayAuth?.subject || req.auth?.userId || req.ip || 'anonymous',
                basePath: req.baseUrl || service.prefix,
                method: 'GET'
              });
            } catch (invalidateError) {
              logProxyFailure({
                message: 'Gateway proxy cache invalidation failed; continuing with response transform',
                error: invalidateError,
                service,
                req,
                upstreamStatusCode,
              });
            }
          }

          try {
            return JSON.stringify(buildSuccessResponse({
              data: payload,
              message: `${service.name} service response`,
              statusCode: upstreamStatusCode,
              requestId,
              meta: {
                service: service.name,
                upstreamStatusCode,
                ...(env.nodeEnv !== 'production' && { target: service.target })
              }
            }));
          } catch (transformError) {
            logProxyFailure({
              message: 'Gateway proxy response transform failed; returning upstream body',
              error: transformError,
              service,
              req,
              upstreamStatusCode,
            });
            return responseBuffer;
          }
        } catch (error) {
          logProxyFailure({
            message: 'Gateway proxy response interceptor failed; returning upstream body',
            error,
            service,
            req,
            upstreamStatusCode,
          });
          return responseBuffer;
        }
      })
    },
    onError(error, req, res) {

      logProxyFailure({
        message: 'Gateway proxy transport failed',
        error,
        service,
        req,
        upstreamStatusCode: null,
      });

      if (res.headersSent) {
        return;
      }

      const statusCode = error.code === 'ECONNREFUSED' ? 502 : 500;

      res.status(statusCode).json(buildErrorResponse({
        message: 'Upstream service unavailable',
        statusCode,
        requestId: req.requestId || req.id,
        details: {
          service: service.name,
          ...(env.nodeEnv !== 'production' && { target: service.target })
        }
      }));
    }
  });

  return (req, res, next) => {
    markStage(req, 'proxy');
    if (breaker) {
      const settle = breaker(req.method);
      if (!settle) {
        event(req, 'proxy.failed', 'proxy', { statusCode: 503 });
        res.setHeader('Retry-After', '3');
        return res.status(503).json(buildErrorResponse({ message: 'Catalog circuit is open', statusCode: 503, requestId: req.requestId }));
      }
      req[attempt] = { complete(ok) { clearTimeout(this.timer); settle(ok); } };
      res.once('close', () => req[attempt].complete(res.writableFinished && res.statusCode < 500));
    }
    req.observedUpstreamAttempt = true;
    return proxy(req, res, next);
  };
}

module.exports = createGatewayProxy;
