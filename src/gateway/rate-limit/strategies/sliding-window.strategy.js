const { randomUUID } = require('crypto');

class SlidingWindowRateLimitStrategy {
  constructor(redisClient) {
    this.redisClient = redisClient;
    this.script = `
      local key = KEYS[1]
      local limit = tonumber(ARGV[1])
      local windowMs = tonumber(ARGV[2])
      local now = tonumber(ARGV[3])
      local member = ARGV[4]
      local windowSeconds = math.ceil(windowMs / 1000)
      local cutoff = now - windowMs

      redis.call('ZREMRANGEBYSCORE', key, 0, cutoff)
      redis.call('ZADD', key, now, member)
      redis.call('EXPIRE', key, windowSeconds)

      local count = redis.call('ZCARD', key)
      local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
      local retryAfter = 0

      if count > 0 and oldest[2] then
        local oldestScore = tonumber(oldest[2])
        local resetInMs = (oldestScore + windowMs) - now
        if resetInMs < 0 then
          resetInMs = 0
        end
        retryAfter = math.ceil(resetInMs / 1000)
      end

      return {count, retryAfter, limit}
    `;
  }

  async evaluate({ key, limit, windowMs, now }) {
    const { recordRedisOperation } = require('../../../modules/monitoring');
    recordRedisOperation('eval_sliding_window');
    const result = await this.redisClient.eval(this.script, {
      keys: [key],
      arguments: [String(limit), String(windowMs), String(now), randomUUID()]
    });

    const count = Number(result[0]);
    const retryAfter = Math.max(0, Number(result[1]));
    const allowed = count <= limit;

    return {
      allowed,
      limit,
      remaining: Math.max(0, limit - count),
      retryAfter,
      resetAfterMs: retryAfter * 1000,
      algorithm: 'sliding-window'
    };
  }
}

module.exports = SlidingWindowRateLimitStrategy;