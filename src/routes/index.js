const env = require('../config/env');
const healthRoutes = require('../modules/health/health.routes');
const { registerGatewayRoutes } = require('../gateway');
const logRoutes = require('../modules/logging/routes/log.routes');

function registerRoutes(app) {
  app.use('/health', healthRoutes);
  app.use(`${env.apiPrefix}/health`, healthRoutes);
  registerGatewayRoutes(app);
  app.use('/logs', logRoutes);
  app.use(`${env.apiPrefix}/logs`, logRoutes);
}

module.exports = registerRoutes;