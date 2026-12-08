const Log = require('../models/log.model');


// This function creates a MongoDB
//  query dynamically based on the filters received from the client.
function buildLogQuery(filters = {}) {
  const query = {};

  if (filters.level) query.level = filters.level;
  if (filters.type) query.type = filters.type;
  if (filters.method) query.method = String(filters.method).toUpperCase();
  if (filters.status) query.status = Number(filters.status);
  if (filters.user) query.user = filters.user;
  if (filters.ip) query.ip = filters.ip;
  if (filters.requestId) query.requestId = filters.requestId;
  if (filters.route) query.route = filters.route;
  if (filters.service) query.service = filters.service;
  if (filters.url) query.url = new RegExp(filters.url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

  if (filters.startDate || filters.endDate) {
    query.timestamp = {};

    if (filters.startDate) {
      query.timestamp.$gte = new Date(filters.startDate);
    }

    if (filters.endDate) {
      query.timestamp.$lte = new Date(filters.endDate);
    }
  }

  return query;
}

async function recordLogEntry(entry) {
  return Log.create(entry);
}

async function listLogs(filters = {}) {
  const page = Math.max(1, Number.parseInt(filters.page || '1', 10));
  const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit || '20', 10)));
  const skip = (page - 1) * limit;
  const query = buildLogQuery(filters);

  const [items, total] = await Promise.all([
    Log.find(query).sort({ timestamp: -1 }).skip(skip).limit(limit).lean(),
    Log.countDocuments(query)
  ]);

  return {
    items,
    page,
    limit,
    total,
    pages: Math.ceil(total / limit)
  };
}

async function recentGatewayRequests({ since, routes, limit }) {
  if (!routes.length) return [];
  const patterns = routes.map((route) => route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const legacyRoute = new RegExp('^(?:' + patterns.join('|') + ')(?:[/?]|$)', 'i');
  return Log.find({
    ...buildLogQuery({ type: 'request', startDate: since }),
    $or: [{ observedRoute: { $in: routes } }, { observedRoute: null, url: legacyRoute }]
  }).select('timestamp method status latencyMs observedRoute url instance cacheHit upstreamAttempted')
    .sort({ timestamp: -1, _id: -1 }).limit(limit).maxTimeMS(1200).lean();
}

async function listDashboardLogs({ query, sort, page, limit }) {
  const [items, total] = await Promise.all([
    Log.find(query).select('timestamp method status latencyMs observedRoute route url instance cacheHit cacheStatus traceId requestId level type service')
      .sort(sort).skip((page - 1) * limit).limit(limit).maxTimeMS(1800).lean(),
    Log.countDocuments(query).maxTimeMS(1800)
  ]);
  return { items, total };
}

function getDashboardTrace(id) {
  return Log.findById(id).select('traceId +trace').maxTimeMS(1500).lean();
}

async function getLogById(id) {
  return Log.findById(id).lean();
}

module.exports = {
  buildLogQuery,
  recordLogEntry,
  listLogs,
  recentGatewayRequests,
  listDashboardLogs,
  getDashboardTrace,
  getLogById
};
