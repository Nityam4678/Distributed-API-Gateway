const AppError = require('../../common/errors/app-error');
const env = require('../../config/env');
const { evaluateRateLimit } = require('../rate-limit');

function createRateLimiter({ serviceName }) {
  return async function rateLimiter(req, res, next) {
    if (!env.rateLimitEnabled) {
      return next();
    }

    const identity = req.gatewayAuth?.subject || req.ip || 'anonymous';

    try {
      const result = await evaluateRateLimit({ serviceName, identity });

      res.setHeader('X-RateLimit-Limit', String(result.limit));
      res.setHeader('X-RateLimit-Remaining', String(result.remaining));
      res.setHeader('Retry-After', String(result.retryAfter));

      if (!result.allowed) {
        return next(new AppError('Too Many Requests', 429, {
          algorithm: result.algorithm,
          service: serviceName,
          identity
        }));
      }

      return next();
    } catch (error) {
      return next(new AppError('Rate limiter unavailable', 503, {
        service: serviceName,
        identity
      }));
    }
  };
}

module.exports = createRateLimiter;