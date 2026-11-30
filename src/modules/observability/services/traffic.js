const mongoose = require('mongoose');
const { recentGatewayRequests } = require('../../logging/services/log.service');
const { canonicalRoute } = require('../../monitoring/route-label');
const { gatewayTargets, knownServices } = require('../utilities/deployment');
const { cached } = require('../utilities/cache');
const { windows } = require('../validators/query');

const services = new Map(knownServices.map(({ prefix, id }) => [prefix, id]));

const getRecent = cached(async (range) => {
  if (mongoose.connection.readyState !== 1) throw new Error('Logs are unavailable');
  const since = new Date(Date.now() - windows[range].seconds * 1000);
  const rows = await recentGatewayRequests({ since, routes: [...services.keys()], limit: 100 });
  return {
    observedAt: new Date().toISOString(),
    events: rows.flatMap((row) => {
      const path = canonicalRoute(row.observedRoute || row.url);
      const service = services.get(path);
      if (!service || !Number.isInteger(row.status) || !row.timestamp) return [];
      return [{
        id: String(row._id),
        time: row.timestamp.toISOString(),
        method: /^(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS|CONNECT|TRACE)$/.test(row.method) ? row.method : 'OTHER',
        path,
        status: row.status,
        duration: Number.isFinite(row.latencyMs) ? row.latencyMs : null,
        instance: gatewayTargets.find(({ instance }) => instance === row.instance)?.id || null,
        service,
        cacheHit: row.cacheHit === true,
        upstreamAttempted: row.upstreamAttempted === true
      }];
    })
  };
}, 5000);

module.exports = { getRecent };
