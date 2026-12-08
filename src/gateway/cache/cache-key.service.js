const { createHash } = require('node:crypto');

const digest = (value) => createHash('sha256').update(value).digest('hex');

function normalizeQuery(query = {}) {
  return Object.entries(query).sort(([left], [right]) => left.localeCompare(right));
}

function buildCachePrefix({ serviceName, userId = 'anonymous', method = 'GET', basePath = '' }) {
  return `gateway:cache:${serviceName}:${method.toUpperCase()}:v2:${digest(userId)}:${basePath.toLowerCase()}:`;
}

function buildCacheKey({ serviceName, method, originalUrl, query = {}, userId = 'anonymous', basePath = '' }) {
  const prefix = buildCachePrefix({ serviceName, method, userId, basePath });
  return prefix + digest(JSON.stringify([originalUrl, normalizeQuery(query)]));
}

module.exports = { buildCacheKey, buildCachePrefix };
