const monitoringMiddleware = require('./middleware/metrics.middleware');
const metricsRoutes = require('./routes/metrics.routes');
const {
  recordBlockedRequest,
  recordCacheEvent,
  recordRedisOperation,
  recordRedisError,
  refreshProcessMetrics
} = require('./metrics');

module.exports = {
  monitoringMiddleware,
  metricsRoutes,
  recordBlockedRequest,
  recordCacheEvent,
  recordRedisOperation,
  recordRedisError,
  refreshProcessMetrics
};