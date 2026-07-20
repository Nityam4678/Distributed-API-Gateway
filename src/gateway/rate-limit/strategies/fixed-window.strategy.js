class FixedWindowRateLimitStrategy {
  constructor(redisClient) {
    this.redisClient = redisClient;
    this.script = `
      local key = KEYS[1]
      local limit = tonumber(ARGV[1])
      local windowSeconds = tonumber(ARGV[2])
      local count = redis.call('INCR', key)

      if count == 1 then
        redis.call('EXPIRE', key, windowSeconds)
      end

      local ttl = redis.call('TTL', key)
      return {count, ttl, limit}
    `;
  }

  async evaluate({ key, limit, windowMs }) {
    const windowSeconds = Math.ceil(windowMs / 1000);
    const { recordRedisOperation } = require('../../../modules/monitoring');
    recordRedisOperation('eval_fixed_window');
    const result = await this.redisClient.eval(this.script, {
      keys: [key],
      arguments: [String(limit), String(windowSeconds)]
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
      algorithm: 'fixed-window'
    };
  }
}

module.exports = FixedWindowRateLimitStrategy;