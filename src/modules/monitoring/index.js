const monitoringMiddleware = require('./middleware/metrics.middleware');
const metricsRoutes = require('./routes/metrics.routes');
const {
  recordBlockedRequest,
  recordAllowedRequest,
  recordCacheEvent,
  recordRedisOperation,
  recordRedisError,
  refreshProcessMetrics
} = require('./metrics');

module.exports = {
  monitoringMiddleware,
  metricsRoutes,
  recordBlockedRequest,
  recordAllowedRequest,
  recordCacheEvent,
  recordRedisOperation,
  recordRedisError,
  refreshProcessMetrics
};