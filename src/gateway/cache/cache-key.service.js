// Without normalization:
// /products?page=2&sort=price
// and /products?sort=price&page=2

function normalizeQuery(query = {}) {
  return Object.entries(query)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${Array.isArray(value) ? value.join(',') : String(value)}`)
    .join('&');
}

//buildCacheKey return  gateway:cache:catalog:GET:123:/products?page=2
function buildCacheKey({ serviceName, method, originalUrl, query = {}, userId = 'anonymous' }) {
  const normalizedQuery = normalizeQuery(query);
  const querySegment = normalizedQuery ? `?${normalizedQuery}` : '';

  return `gateway:cache:${serviceName}:${method.toUpperCase()}:${userId}:${originalUrl}${querySegment}`;
}
// buildCachePrefix return gateway:cache:catalog:GET:123:/products
function buildCachePrefix({ serviceName, userId = 'anonymous', method = 'GET', basePath = '' }) {
  return `gateway:cache:${serviceName}:${method.toUpperCase()}:${userId}:${basePath}`;
}

module.exports = {
  buildCacheKey,
  buildCachePrefix,
  normalizeQuery
};