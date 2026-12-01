const env = require('../../config/env');
const logger = require('../../config/logger');
const { buildErrorResponse } = require('../http/api-response');
const { markError } = require('../../modules/telemetry/request');

function errorHandler(error, req, res, next) {
  void next;

  const statusCode = error.statusCode || error.status || 500;
  const isClientError = statusCode < 500;
  markError(req, statusCode);

  if (statusCode >= 500) {
    logger.error({ err: error, requestId: req.requestId }, 'Unhandled application error');
  } else {
    logger.warn({ err: error, requestId: req.requestId }, 'Request failed');
  }

  res.status(statusCode).json(buildErrorResponse({
    message: isClientError ? error.message : 'Internal Server Error',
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