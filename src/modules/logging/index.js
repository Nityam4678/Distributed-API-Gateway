const requestLoggerMiddleware = require('./middleware/request-logger.middleware');
const logRoutes = require('./routes/log.routes');

module.exports = {
  requestLoggerMiddleware,
  logRoutes
};