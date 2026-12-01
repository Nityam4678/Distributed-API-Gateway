const express = require('express');
const cors = require('cors');
const compression = require('compression');
const helmet = require('helmet');
const env = require('./config/env');
const registerRoutes = require('./routes');
const requestIdMiddleware = require('./common/middleware/request-id');
const requestLoggerMiddleware = require('./modules/logging/middleware/request-logger.middleware');
const { monitoringMiddleware } = require('./modules/monitoring');
const { notFoundHandler } = require('./common/errors/not-found');
const { errorHandler } = require('./common/errors/error-handler');
const { stampLabResponse } = require('./modules/traffic-lab/observations');
const { gatewayOffline } = require('./modules/chaos/faults');
const { enabled: chaosEnabled, gateways } = require('./modules/chaos/config');
const { servicesByRoute } = require('./modules/telemetry/protocol');
const { canonicalRoute } = require('./modules/monitoring/route-label');

function createCorsOrigin(originValue) {
  if (!originValue || originValue === '*') {
    return true;
  }

  return originValue.split(',').map((value) => value.trim());
}

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.setHeader('x-api-server', env.instanceName);
  if (chaosEnabled && gateways.includes(env.instanceName)) res.setHeader('X-Nexus-Observed-Gateway', env.instanceName);
  next();
});
app.use(requestIdMiddleware);
app.use((req, res, next) => {
  stampLabResponse(req, res);
  next();
});
app.use(helmet());
app.use(cors({ origin: createCorsOrigin(env.corsOrigin) }));
app.use(compression());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(monitoringMiddleware);
app.use(requestLoggerMiddleware);

if (chaosEnabled) app.use((req, res, next) => {
  if (servicesByRoute.has(canonicalRoute(req.originalUrl)) && gatewayOffline(env.instanceName)) {
    return res.status(503).json({ message: 'Gateway data plane unavailable' });
  }
  return next();
});

registerRoutes(app);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
