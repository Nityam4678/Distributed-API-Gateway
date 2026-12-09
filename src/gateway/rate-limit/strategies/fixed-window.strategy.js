class FixedWindowRateLimitStrategy {
  constructor(redisClient) {
    this.redisClient = redisClient;
    this.script = `
      local key = KEYS[1]
      local limit = tonumber(ARGV[1])
      local windowMs = tonumber(ARGV[2])
      local count = redis.call('INCR', key)

      if count == 1 then
        redis.call('PEXPIRE', key, windowMs)
      end

      local ttl = redis.call('PTTL', key)
      return {count, ttl, limit}
    `;
  }

  async evaluate({ key, limit, windowMs }) {
    const { recordRedisOperation } = require('../../../modules/monitoring');
    recordRedisOperation('eval_fixed_window');
    const result = await this.redisClient.eval(this.script, {
      keys: [key],
      arguments: [String(limit), String(windowMs)]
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
      algorithm: 'fixed-window'
    };
  }
}

module.exports = FixedWindowRateLimitStrategy;
