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
      local cutoff = now - windowMs

      redis.call('ZREMRANGEBYSCORE', key, 0, cutoff)
      redis.call('ZADD', key, now, member)
      redis.call('PEXPIRE', key, windowMs)

      local count = redis.call('ZCARD', key)
      -- All attempts count, including rejected ones. Only the newest limit
      -- entries can influence the next decision or its earliest retry time.
      if count > limit then
        redis.call('ZREMRANGEBYRANK', key, 0, count - limit - 1)
      end
      local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
      return {count, math.max(0, tonumber(oldest[2]) + windowMs - now)}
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
    const resetAfterMs = Math.max(0, Number(result[1]));
    const allowed = count <= limit;

    return {
      allowed,
      limit,
      remaining: Math.max(0, limit - count),
      retryAfter: Math.ceil(resetAfterMs / 1000),
      resetAfterMs,
      algorithm: 'sliding-window'
    };
  }
}

module.exports = SlidingWindowRateLimitStrategy;
