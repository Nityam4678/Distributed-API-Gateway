const express = require('express');
const { authenticateMonitoringToken, requireRole } = require('../../auth/middlewares/auth.middleware');
const { buildErrorResponse } = require('../../../common/http/api-response');
const AppError = require('../../../common/errors/app-error');
const { controllers } = require('../controllers/observability');
const { validateQuery } = require('../validators/query');
const { PrometheusUnavailable } = require('../utilities/prometheus');
const { hasMonitoringSecret } = require('../utilities/auth');

const { registerDashboardRoutes } = require('./dashboards');
const { registerTrafficLabRoutes } = require('../../traffic-lab/routes');
const { registerChaosRoutes } = require('../../chaos/routes');
const { registerAssistant } = require('../../assistant/routes');

const router = express.Router();

router.use((req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  if (!req.get('authorization')?.startsWith('Bearer ')) {
    return next(new AppError('Authorization token is required', 401));
  }
  if (!hasMonitoringSecret()) return next(new AppError('Monitoring JWT is not configured', 503));
  return next();
});
router.use(authenticateMonitoringToken);
router.use(requireRole('admin'));
registerDashboardRoutes(router);
registerTrafficLabRoutes(router);
registerChaosRoutes(router);
registerAssistant(router);

for (const [path, handler] of Object.entries(controllers)) {
  const params = ['services', 'health'].includes(path) ? [] : ['range'];
  if (path === 'traffic') params.push('limit');
  router.get('/' + path, ...validateQuery(params), handler);
}

router.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const statusCode = error instanceof PrometheusUnavailable ? 503 : error.statusCode || 500;
  const message = error instanceof PrometheusUnavailable ? 'Prometheus metrics are unavailable'
    : statusCode < 500 || [502, 503].includes(statusCode) && /^\/(?:traffic-lab|chaos)\//.test(req.path) && error instanceof AppError
      ? error.message : 'Observability is unavailable';
  return res.status(statusCode).json(buildErrorResponse({ message, statusCode, requestId: req.requestId }));
});

module.exports = router;
