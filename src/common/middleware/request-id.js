const { randomUUID } = require('crypto');
const { beginRequest } = require('../../modules/telemetry/request');
const safeRequestId = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}$/;

function requestIdMiddleware(req, res, next) {
  const incoming = req.id || req.get('x-request-id');
  const requestId = typeof incoming === 'string' && safeRequestId.test(incoming) ? incoming : randomUUID();

  req.id = requestId;
  req.requestId = requestId;
  res.setHeader('x-request-id', requestId);

  beginRequest(req, res);
  next();
}

module.exports = requestIdMiddleware;
