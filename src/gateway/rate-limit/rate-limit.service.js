const env = require('../../config/env');
const { getRedisClient } = require('../../config/redis');
const { createRateLimitStrategy } = require('./rate-limit.factory');

function buildRateLimitKey({ serviceName, identity }) {
  return `gateway:rate-limit:${env.rateLimitAlgorithm}:${serviceName}:${identity}`;
}

function buildRateLimitContext({ serviceName, identity }) {
  return {
    key: buildRateLimitKey({ serviceName, identity }),
    limit: env.rateLimitLimit,
    windowMs: env.rateLimitWindowMs,
    now: Date.now(),
    serviceName,
    identity
  };
}

async function evaluateRateLimit({ serviceName, identity }) {
  const redisClient = getRedisClient();
  const strategy = createRateLimitStrategy(redisClient);
  const context = buildRateLimitContext({ serviceName, identity });

  return strategy.evaluate(context);
}

module.exports = {
  evaluateRateLimit,
  buildRateLimitKey,
  buildRateLimitContext
};