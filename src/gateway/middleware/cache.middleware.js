const env = require('../../config/env');
const logger = require('../../config/logger');
const { getCachedResponse } = require('../cache');
const { recordCacheEvent } = require('../../modules/monitoring');

function createCacheMiddleware(service) {
  return async function cacheMiddleware(req, res, next) { 
    if (!env.cacheEnabled || req.method !== 'GET') {
      return next();
    }

    const userId = req.gatewayAuth?.subject || req.auth?.userId || req.ip || 'anonymous';
    const context = {
      serviceName: service.name,
      method: req.method,
      originalUrl: req.originalUrl,
      query: req.query,
      userId
    };

    try {
      const cached = await getCachedResponse(context);

      if (cached.hit && cached.payload) {
        recordCacheEvent({
          result: 'hit',
          service: service.name,
          instance: req.get('x-api-server') || env.instanceName || 'gateway'
        });

        res.setHeader('X-Cache', 'HIT');
        res.setHeader('X-Cache-Key', cached.cacheKey);
        res.setHeader('X-Cache-TTL-Remaining', String(cached.payload.ttlRemaining || 0));

        Object.entries(cached.payload.headers || {}).forEach(([name, value]) => {
          if (value !== undefined && value !== null) {
            res.setHeader(name, value);
          }
        });

        return res.status(cached.payload.statusCode).json(cached.payload.body);
      }

      req.cacheContext = context;
      recordCacheEvent({
        result: 'miss',
        service: service.name,
        instance: req.get('x-api-server') || env.instanceName || 'gateway'
      });

      res.setHeader('X-Cache', 'MISS');
      res.setHeader('X-Cache-Key', cached.cacheKey);

      return next();
    } catch (error) {
      logger.error({ err: error, service: service.name, requestId: req.requestId }, 'Cache middleware failed');
      return next();
    }
  };
}

module.exports = createCacheMiddleware;