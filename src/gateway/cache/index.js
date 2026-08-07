const { getCachedResponse, setCachedResponse, invalidateCache } = require('./cache.service');

module.exports = {
  getCachedResponse,
  setCachedResponse,
  invalidateCache
};
// invalidateCache - > delete cache 