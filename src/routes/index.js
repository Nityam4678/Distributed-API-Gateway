const env = require('../config/env');
const healthRoutes = require('../modules/health/health.routes');
const observabilityRoutes = require('../modules/observability/routes/observability');
const { registerGatewayRoutes } = require('../gateway');
const logRoutes = require('../modules/logging/routes/log.routes');
const { mongoOptimizationRoutes } = require('../modules/optimization');
const { metricsRoutes } = require('../modules/monitoring');

 
function registerRoutes(app) {
  app.use('/health', healthRoutes);
  app.use(`${env.apiPrefix}/health`, healthRoutes);
  app.use(`${env.apiPrefix}/observability`, observabilityRoutes);
  registerGatewayRoutes(app);
  app.use('/logs', logRoutes);
  app.use(`${env.apiPrefix}/logs`, logRoutes);
  app.use('/optimization', mongoOptimizationRoutes);
  app.use(`${env.apiPrefix}/optimization`, mongoOptimizationRoutes);
  app.use('/metrics', metricsRoutes);
  app.use(`${env.apiPrefix}/metrics`, metricsRoutes);
}

module.exports = registerRoutes;