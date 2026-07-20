const { createProxyMiddleware, responseInterceptor, fixRequestBody } = require('http-proxy-middleware');
const env = require('../../config/env');
const logger = require('../../config/logger');
const AppError = require('../../common/errors/app-error');
const { buildSuccessResponse, buildErrorResponse } = require('../../common/http/api-response');
const { setCachedResponse, invalidateCache } = require('../cache');

function createGatewayProxy(service) {
  const proxy = createProxyMiddleware({
    target: service.target,
    changeOrigin: true,
    ws: true,
    xfwd: true,
    selfHandleResponse: true,
    on: {
      proxyReq(proxyReq, req) {
        proxyReq.setHeader('x-request-id', req.requestId || req.id);
        proxyReq.setHeader('x-gateway-service', service.name);

        if (req.gatewayAuth) {
          proxyReq.setHeader('x-gateway-subject', req.gatewayAuth.subject || '');
          proxyReq.setHeader('x-gateway-role', req.gatewayAuth.role || '');
          proxyReq.setHeader('x-gateway-email', req.gatewayAuth.email || '');
        }

        fixRequestBody(proxyReq, req);
      },
      proxyRes: responseInterceptor(async (responseBuffer, proxyRes, req, res) => {
        const contentType = String(proxyRes.headers['content-type'] || '');
        const requestId = req.requestId || req.id;

        res.setHeader('x-request-id', requestId);
        res.setHeader('x-gateway-service', service.name);

        if (!env.gatewayResponseFormat || !contentType.includes('application/json')) {
          return responseBuffer;
        }

        let payload;

        try {
          payload = JSON.parse(responseBuffer.toString('utf8'));
        } catch (error) {
          return responseBuffer;
        }

        if (req.method === 'GET' && req.cacheContext) {
          await setCachedResponse(req.cacheContext, {
            statusCode: proxyRes.statusCode || 200,
            headers: {
              'content-type': contentType
            },
            body: payload
          });
        }

        if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
          await invalidateCache({
            serviceName: service.name,
            userId: req.gatewayAuth?.subject || req.auth?.userId || req.ip || 'anonymous',
            basePath: req.baseUrl || service.prefix,
            method: 'GET'
          });
        }

        return JSON.stringify(buildSuccessResponse({
          data: payload,
          message: `${service.name} service response`,
          statusCode: proxyRes.statusCode || 200,
          requestId,
          meta: {
            service: service.name,
            upstreamStatusCode: proxyRes.statusCode || 200,
            target: service.target
          }
        }));
      })
    },
    onError(error, req, res) {
      logger.error({ err: error, service: service.name, requestId: req.requestId }, 'Gateway proxy failed');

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
          target: service.target
        }
      }));
    }
  });

  return (req, res, next) => proxy(req, res, next);
}

module.exports = createGatewayProxy;