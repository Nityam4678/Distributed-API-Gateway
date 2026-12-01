const { randomUUID } = require('node:crypto');
const env = require('../../config/env');
const { canonicalRoute } = require('../monitoring/route-label');
const { gatewayTargets } = require('../observability/utilities/deployment');
const { methods, servicesByRoute } = require('./protocol');
const publisher = require('./publisher');

const context = Symbol('telemetry');
const enabled = process.env.TELEMETRY_ENABLED === 'true';
const gatewayInstance = gatewayTargets.find(({ instance }) => instance === env.instanceName)?.id;

function beginRequest(req, res) {
  if (!enabled || !gatewayInstance) return;
  try {
    const route = canonicalRoute(req.originalUrl);
    const service = servicesByRoute.get(route);
    if (!service) return;
    const enqueue = publisher.samplePublisher();
    if (!enqueue) return;
    req[context] = {
      enqueue, route, service, requestId: randomUUID(), sequence: 0,
      started: process.hrtime.bigint(), stage: 'gateway', trace: [], ended: false
    };
    event(req, 'request.received', 'gateway', { sourceNode: null, destinationNode: gatewayInstance });
    res.once('finish', () => {
      if (!req[context].monitored) finishRequest(req, res);
    });
    res.once('close', () => {
      if (!res.writableFinished) finishRequest(req, res, true);
    });
  } catch {
    // Telemetry is independent of request processing.
  }
}

function markStage(req, stage) {
  const state = req[context];
  if (state) {
    state.stage = stage;
    state.stageStartedAt = elapsed(state);
  }
}

function elapsed(state) {
  return Number((Number(process.hrtime.bigint() - state.started) / 1e6).toFixed(2));
}

function traceForRequest(req) {
  const state = req[context];
  return state ? { traceId: state.requestId, trace: state.trace } : {};
}

function event(req, type, stage, details = {}) {
  const state = req?.[context];
  if (!state || state.ended) return;
  state.stage = stage;
  try {
    const item = {
      version: 1, eventId: randomUUID(), timestamp: Date.now(), type,
      requestId: state.requestId, sequence: ++state.sequence, gatewayInstance,
      service: state.service, method: methods.has(req.method) ? req.method : 'OTHER', route: state.route, stage,
      sourceNode: Object.hasOwn(details, 'sourceNode') ? details.sourceNode : gatewayInstance,
      destinationNode: details.destinationNode ?? null,
      statusCode: details.statusCode ?? null,
      durationMs: elapsed(state),
      ...(!type.startsWith('request.') && state.stageStartedAt !== undefined ? { stageStartedMs: state.stageStartedAt } : {})
    };
    if (state.trace.length < 24) state.trace.push(item);
    state.enqueue(item);
  } catch {
    // A telemetry failure cannot interrupt the middleware chain.
  }
}

function markMonitored(req) {
  if (req[context]) req[context].monitored = true;
}

function markError(req, statusCode) {
  if (req[context]) req[context].errorStatus = statusCode;
}

function finishRequest(req, res, aborted = false) {
  const state = req[context];
  if (!state || state.ended) return;
  const statusCode = !aborted || res.headersSent ? res.statusCode : state.errorStatus ?? null;
  event(req, aborted ? 'request.aborted' : 'request.completed', state.stage, { statusCode });
  state.ended = true;
}

function redisResult(req, type, statusCode) {
  event(req, type, 'cache', { sourceNode: 'redis', destinationNode: gatewayInstance, statusCode });
}

function proxyResponse(req, service, statusCode) {
  event(req, statusCode >= 500 ? 'proxy.failed' : 'proxy.completed', 'proxy',
    { sourceNode: service, destinationNode: gatewayInstance, statusCode });
}

module.exports = { beginRequest, event, markStage, markMonitored, markError, finishRequest, redisResult, proxyResponse, traceForRequest };
