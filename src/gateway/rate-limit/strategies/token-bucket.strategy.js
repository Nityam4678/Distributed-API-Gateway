class TokenBucketRateLimitStrategy {
  constructor(redisClient) {
    this.redisClient = redisClient;
    this.script = `
      local key = KEYS[1]
      local limit = tonumber(ARGV[1])
      local windowMs = tonumber(ARGV[2])
      local now = tonumber(ARGV[3])
      local refillRatePerMs = limit / windowMs
      local ttlMs = windowMs * 2

      local data = redis.call('HMGET', key, 'tokens', 'lastRefill')
      local tokens = tonumber(data[1])
      local lastRefill = tonumber(data[2])

      if tokens == nil then
        tokens = limit
      end

      if lastRefill == nil then
        lastRefill = now
      end

      local elapsedMs = now - lastRefill
      if elapsedMs < 0 then
        elapsedMs = 0
      end

      tokens = math.min(limit, tokens + (elapsedMs * refillRatePerMs))

      local allowed = 0
      if tokens >= 1 then
        allowed = 1
        tokens = tokens - 1
      end

      local retryAfter = 0
      if allowed == 0 then
        local deficit = 1 - tokens
        retryAfter = math.ceil((deficit / refillRatePerMs) / 1000)
      end

      redis.call('HSET', key, 'tokens', tokens, 'lastRefill', now)
      redis.call('PEXPIRE', key, ttlMs)

      return {allowed, tokens, retryAfter, limit}
    `;
  }

  async evaluate({ key, limit, windowMs, now }) {
    const { recordRedisOperation } = require('../../../modules/monitoring');
    recordRedisOperation('eval_token_bucket');
    const result = await this.redisClient.eval(this.script, {
      keys: [key],
      arguments: [String(limit), String(windowMs), String(now)]
    });

    const allowed = Number(result[0]) === 1;
    const tokens = Number(result[1]);
    const retryAfter = Math.max(0, Number(result[2]));

    return {
      allowed,
      limit,
      remaining: allowed ? Math.max(0, Math.floor(tokens)) : 0,
      retryAfter,
      resetAfterMs: retryAfter * 1000,
      algorithm: 'token-bucket'
    };
  }
}

module.exports = TokenBucketRateLimitStrategy;