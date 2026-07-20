const env = require('../../config/env');
const FixedWindowRateLimitStrategy = require('./strategies/fixed-window.strategy');
const SlidingWindowRateLimitStrategy = require('./strategies/sliding-window.strategy');
const TokenBucketRateLimitStrategy = require('./strategies/token-bucket.strategy');

function createRateLimitStrategy(redisClient) {
  switch (env.rateLimitAlgorithm) {
    case 'sliding-window':
      return new SlidingWindowRateLimitStrategy(redisClient);
    case 'token-bucket':
      return new TokenBucketRateLimitStrategy(redisClient);
    case 'fixed-window':
    default:
      return new FixedWindowRateLimitStrategy(redisClient);
  }
}

module.exports = {
  createRateLimitStrategy
};