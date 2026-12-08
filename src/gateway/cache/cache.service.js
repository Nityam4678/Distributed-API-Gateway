const env = require('../../config/env');
const { getRedisClient } = require('../../config/redis');
const { buildCacheKey, buildCachePrefix } = require('./cache-key.service');
const { recordRedisOperation, recordRedisError } = require('../../modules/monitoring');

function getHashKey(cacheKey) {
  return `data:${cacheKey}`;
} 

async function getCachedResponse(context) {
  const redisClient = getRedisClient();
  const cacheKey = buildCacheKey(context);

  if (!env.cacheEnabled || !redisClient.isOpen) {
    return { hit: false, cacheKey, payload: null, available: false };
  }

  recordRedisOperation('hgetall');
  const cached = await redisClient.hGetAll(getHashKey(cacheKey));

  if (!cached || Object.keys(cached).length === 0) {
    return { hit: false, cacheKey, payload: null };
  }

  return {
    hit: true,
    cacheKey,
    payload: {
      statusCode: Number(cached.statusCode || 200),
      headers: cached.headers ? JSON.parse(cached.headers) : {},
      body: cached.body ? JSON.parse(cached.body) : null,
      ttlRemaining: Number(cached.ttlRemaining || 0)
    }
  };
}

async function setCachedResponse(context, response) {
  const redisClient = getRedisClient();

  if (!env.cacheEnabled || !redisClient.isOpen) {
    return null;
  }

  const cacheKey = buildCacheKey(context);
  const hashKey = getHashKey(cacheKey);

  recordRedisOperation('hset');
  const fields = {
    statusCode: String(response.statusCode),
    headers: JSON.stringify(response.headers || {}),
    body: JSON.stringify(response.body ?? null),
    createdAt: new Date().toISOString(),
    ttlSeconds: String(env.cacheTtlSeconds)
  };

  recordRedisOperation('expire');
  await redisClient.multi().hSet(hashKey, fields).expire(hashKey, env.cacheTtlSeconds).exec();

  return cacheKey;
}

async function invalidateCache(context) {
  const redisClient = getRedisClient();

  if (!env.cacheInvalidationEnabled || !redisClient.isOpen) {
    return 0;
  }

  const prefix = buildCachePrefix(context);
  let removed = 0;

  const pattern = getHashKey(prefix).replace(/[\\*?\[\]]/g, '\\$&');
  for await (const key of redisClient.scanIterator({ MATCH: `${pattern}*` })) {
    recordRedisOperation('del');
    await redisClient.del(key);
    removed += 1;
  }

  return removed;
}

module.exports = {
  getCachedResponse,
  setCachedResponse,
  invalidateCache,
  getHashKey
};
