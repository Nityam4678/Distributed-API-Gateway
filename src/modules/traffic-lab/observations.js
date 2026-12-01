const env = require('../../config/env');
const { enabled, catalogPath, echoPath } = require('./config');
const { traceForRequest } = require('../telemetry/request');

function isLabEcho(req) {
  return enabled && echoPath && req.method === 'POST' &&
    req.originalUrl.split('?')[0].toLowerCase().replace(/\/$/, '') === echoPath.toLowerCase();
}

function stampLabResponse(req, res) {
  if (!enabled || !['gateway', 'api1', 'api2'].includes(env.instanceName)) return;
  const path = req.originalUrl.split('?')[0];
  if (path !== catalogPath && path !== echoPath) return;
  res.setHeader('X-Nexus-Gateway', env.instanceName);
  const { traceId } = traceForRequest(req);
  if (traceId) res.setHeader('X-Nexus-Trace-Id', traceId);
  else res.removeHeader('X-Nexus-Trace-Id');
  if (req.observedCacheStatus) res.setHeader('X-Nexus-Cache', req.observedCacheStatus);
  else res.removeHeader('X-Nexus-Cache');
}

module.exports = { stampLabResponse, isLabEcho };
