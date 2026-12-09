const env = require('../../config/env');
const logger = require('../../config/logger');
const { buildErrorResponse } = require('../http/api-response');
const { markError } = require('../../modules/telemetry/request');

function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  const statusCode = error.statusCode || error.status || 500;
  const isClientError = statusCode < 500;
  markError(req, statusCode);

  if (statusCode >= 500) {
    logger.error('Unhandled application error', { err: error, requestId: req.requestId, statusCode });
  } else {
    logger.warn('Request failed', { requestId: req.requestId, statusCode });
  }

  res.status(statusCode).json(buildErrorResponse({
    message: error.type === 'entity.parse.failed' ? 'Invalid JSON body' : isClientError ? error.message : 'Internal Server Error',
    statusCode,
    requestId: req.requestId,
    ...(env.nodeEnv !== 'production' && {
      stack: error.stack,
      details: error.details || null
    })
  }));
}

module.exports = {
  errorHandler
};
