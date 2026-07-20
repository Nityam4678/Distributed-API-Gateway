const { randomUUID } = require('crypto');

function requestIdMiddleware(req, res, next) {
  const requestId = req.id || req.get('x-request-id') || randomUUID();

  req.id = requestId;
  req.requestId = requestId;
  res.setHeader('x-request-id', requestId);

  next();
}

module.exports = requestIdMiddleware;