const mongoose = require('mongoose');
const AppError = require('../../../common/errors/app-error');
const { buildLogQuery, listDashboardLogs, getDashboardTrace } = require('../../logging/services/log.service');
const { canonicalRoute } = require('../../monitoring/route-label');
const { sanitizeEvent, methods } = require('../../telemetry/protocol');
const { gatewayTargets, knownServices } = require('../utilities/deployment');
const { windows } = require('../validators/query');

const services = new Map(knownServices.map(({ id, prefix }) => [id, prefix]));
const byRoute = new Map(knownServices.map(({ id, prefix }) => [prefix, id]));
const storageIds = new Map(gatewayTargets.map(({ instance, id }) => [id, instance]));
const levels = new Set(['http', 'error', 'warn', 'info', 'debug', 'verbose', 'silly']);
const cacheStates = new Set(['hit', 'miss', 'error', 'bypass']);
const sortFields = { time: 'timestamp', duration: 'latencyMs', status: 'status' };
const safeId = /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;
const mongoId = /^[a-f0-9]{24}$/i;
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function normalizedRecord(row) {
  const route = canonicalRoute(row.observedRoute || row.url || row.route);
  const status = Number.isInteger(row.status) ? row.status : null;
  const method = methods.has(row.method) ? row.method : null;
  return {
    id: String(row._id), traceId: safeId.test(row.traceId || '') ? row.traceId : null,
    requestId: safeId.test(row.requestId || '') ? row.requestId : null,
    time: row.timestamp?.toISOString() || null, method, route,
    service: byRoute.get(route) || (row.type !== 'request' && services.has(row.service) ? row.service : null),
    instance: gatewayTargets.find(({ instance }) => row.instance === instance)?.id || null,
    status,
    duration: Number.isFinite(row.latencyMs) ? row.latencyMs : null,
    cacheStatus: cacheStates.has(row.cacheStatus) ? row.cacheStatus : row.cacheHit === true ? 'hit' : null,
    level: levels.has(row.level) ? row.level : null
  };
}

function buildRecordsQuery(options, requestsOnly) {
  const { q, requestId, service, method, instance, status, level, cache, range = '1h' } = options;
  const query = buildLogQuery({
    type: requestsOnly ? 'request' : undefined, method, level,
    startDate: new Date(Date.now() - windows[range].seconds * 1000)
  });
  const conditions = [];
  if (service || requestsOnly) {
    const routes = service ? [services.get(service)] : [...services.values()];
    const pattern = new RegExp('^(?:' + routes.map(escape).join('|') + ')(?:[/?]|$)', 'i');
    conditions.push({ $or: [
      { observedRoute: { $in: routes } }, { observedRoute: null, url: pattern },
      ...(!requestsOnly && service ? [{ service, type: { $ne: 'request' } }] : [])
    ] });
  }
  if (instance) query.instance = storageIds.get(instance);
  if (cache === 'hit') conditions.push({ $or: [{ cacheStatus: 'hit' }, { cacheStatus: null, cacheHit: true }] });
  else if (cache) query.cacheStatus = cache;
  if (status) {
    const start = Number(status[0]) * 100;
    query.status = status.length === 3 && status.endsWith('xx') ? { $gte: start, $lt: start + 100 } : Number(status);
  }
  if (requestId) {
    conditions.push({ $or: [{ traceId: requestId }, { requestId }] });
  }
  if (q) {
    const literal = new RegExp(escape(q), 'i');
    const searchable = ['observedRoute', 'method', 'level', 'instance', 'service', 'requestId', 'traceId']
      .map((field) => ({ [field]: literal }));
    if (mongoId.test(q)) searchable.push({ _id: new mongoose.Types.ObjectId(q) });
    conditions.push({ $or: searchable });
  }
  if (conditions.length) query.$and = conditions;
  return query;
}

function connected() {
  if (mongoose.connection.readyState !== 1) throw new AppError('Request history unavailable', 503);
}

async function records(options, requestsOnly) {
  connected();
  const page = Number(options.page || 1);
  const limit = Number(options.limit || 20);
  const direction = options.order === 'asc' ? 1 : -1;
  const sort = { [sortFields[options.sort || 'time']]: direction, _id: direction };
  const { items, total } = await listDashboardLogs({ query: buildRecordsQuery(options, requestsOnly), sort, page, limit });
  return { items: items.map(normalizedRecord), total, page, pages: Math.min(100, Math.ceil(total / limit)), limit };
}

async function trace(id) {
  connected();
  const row = await getDashboardTrace(id);
  if (!row) throw new AppError('Request record not found', 404);
  const events = (row.trace || []).slice(0, 24).map(sanitizeEvent)
    .filter((event) => event?.requestId && event.requestId === row.traceId)
    .sort((a, b) => a.sequence - b.sequence);
  return { events };
}

module.exports = { records, trace, normalizedRecord, buildRecordsQuery, safeId, mongoId, levels, cacheStates, services, storageIds, sortFields };
