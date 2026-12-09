const AppError = require('../../common/errors/app-error');
const env = require('../../config/env');
const { evaluateRateLimit } = require('../rate-limit');
const { recordBlockedRequest, recordAllowedRequest } = require('../../modules/monitoring');
const { event, markStage } = require('../../modules/telemetry/request');
const { labIdentity } = require('../../modules/traffic-lab/identity');

function createRateLimiter({ serviceName }) {
  return async function rateLimiter(req, res, next) {
    if (!env.rateLimitEnabled) {
      return next();
    }

    markStage(req, 'rate_limit');
    const identity = labIdentity(req, serviceName) || req.gatewayAuth?.subject || req.ip || 'anonymous';

    try {
      const result = await evaluateRateLimit({ serviceName, identity });

      res.setHeader('X-RateLimit-Limit', String(result.limit));
      res.setHeader('X-RateLimit-Remaining', String(result.remaining));

      if (!result.allowed) {
        res.setHeader('Retry-After', String(result.retryAfter));
        event(req, 'rate_limit.blocked', 'rate_limit', { statusCode: 429 });
        recordBlockedRequest({
          reason: 'rate_limit',
          service: serviceName
        });

        return next(new AppError('Too Many Requests', 429, {
          algorithm: result.algorithm,
          service: serviceName,
          identity
        }));
      }

      recordAllowedRequest(serviceName);
      event(req, 'rate_limit.allowed', 'rate_limit');
      return next();
    } catch (error) {
      recordBlockedRequest({ reason: 'limiter_unavailable', service: serviceName });
      return next(new AppError('Rate limiter unavailable', 503, {
        service: serviceName,
        identity
      }));
    }
  };
}

module.exports = createRateLimiter;
