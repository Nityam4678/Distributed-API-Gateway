const env = require('../../config/env');
const { createHash } = require('node:crypto');
const logger = require('../../config/logger');
const { getCachedResponse } = require('../cache');
const { recordCacheEvent, recordRedisError } = require('../../modules/monitoring');
const { event, markStage, redisResult } = require('../../modules/telemetry/request');
const { stampLabResponse } = require('../../modules/traffic-lab/observations');

function createCacheMiddleware(service) {
  return async function cacheMiddleware(req, res, next) { 
    if (!env.cacheEnabled || req.method !== 'GET' || req.get('cookie') || (req.get('authorization') && !req.gatewayAuth)) {
      req.observedCacheStatus = 'bypass';
      return next();
    }

    markStage(req, 'cache');
    const userId = req.gatewayAuth?.subject || req.auth?.userId || req.ip || 'anonymous';
    const context = {
      serviceName: service.name,
      method: req.method,
      originalUrl: req.originalUrl,
      query: req.query,
      basePath: req.baseUrl || service.prefix,
      userId
    };

    try {
      const cached = await getCachedResponse(context);
      if (typeof cached.cacheKey === 'string') {
        res.setHeader('X-Cache-Key', createHash('sha256').update(cached.cacheKey).digest('hex'));
      }

      if (cached.hit && cached.payload) {
        redisResult(req, 'cache.hit', cached.payload.statusCode);
        req.observedCacheHit = true;
        req.observedCacheStatus = 'hit';
        stampLabResponse(req, res);
        recordCacheEvent({
          result: 'hit',
          service: service.name
        });

        res.setHeader('X-Cache', 'HIT');
        res.setHeader('X-Cache-TTL-Remaining', String(cached.payload.ttlRemaining || 0));

        Object.entries(cached.payload.headers || {}).forEach(([name, value]) => {
          if (value !== undefined && value !== null) {
            res.setHeader(name, value);
          }
        });

        return res.status(cached.payload.statusCode).json(cached.payload.body);
      }

      req.observedCacheStatus = cached.available === false ? 'error' : 'miss';
      stampLabResponse(req, res);
      if (cached.available === false) event(req, 'cache.error', 'cache');
      else redisResult(req, 'cache.miss');
      req.cacheContext = context;
      recordCacheEvent({
        result: cached.available === false ? 'error' : 'miss',
        service: service.name
      });

      res.setHeader('X-Cache', 'MISS');

      return next();
    } catch (error) {
      req.observedCacheStatus = 'error';
      stampLabResponse(req, res);
      recordRedisError('cache_lookup');
      recordCacheEvent({ result: 'error', service: service.name });
      event(req, 'cache.error', 'cache');
      logger.error({ err: error, service: service.name, requestId: req.requestId }, 'Cache middleware failed');
      return next();
    }
  };
}

module.exports = createCacheMiddleware;
