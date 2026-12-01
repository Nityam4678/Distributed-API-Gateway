const { randomUUID } = require('crypto');
const { beginRequest } = require('../../modules/telemetry/request');

function requestIdMiddleware(req, res, next) {
  const requestId = req.id || req.get('x-request-id') || randomUUID();

  req.id = requestId;
  req.requestId = requestId;
  res.setHeader('x-request-id', requestId);

  beginRequest(req, res);
  next();
}

module.exports = requestIdMiddleware;