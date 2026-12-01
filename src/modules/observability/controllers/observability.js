const { buildSuccessResponse } = require('../../../common/http/api-response');
const { getMetrics, getTimeseries } = require('../services/metrics');
const { getHealth } = require('../services/health');
const { getRecent } = require('../services/traffic');
const env = require('../../../config/env');

const unavailable = { state: 'unavailable', partial: false, observedAt: null };
const fields = (keys, data) => Object.fromEntries(keys.map((key) => [key, data[key]]));

function controller(load) {
  return async (req, res, next) => {
    try {
      const data = await load(req.query.range || '1h', Number(req.query.limit || 30));
      res.json(buildSuccessResponse({ data, requestId: req.requestId }));
    } catch (error) {
      next(error);
    }
  };
}

async function getTopology(range) {
  const [health, metrics] = await Promise.all([
    getHealth(), getMetrics(range).catch(() => null)
  ]);
  const { nodes, edges, observedAt, profile } = health;
  const byId = new Map(metrics?.instances.map((row) => [row.id, row]));
  return { nodes: nodes.map((node) => ({ ...node, metrics: byId.get(node.id) || null })),
    edges, observedAt, profile, source: metrics?.source || unavailable };
}

async function getTraffic(range, limit) {
  const [metrics, recent] = await Promise.all([
    getMetrics(range).catch(() => null), getRecent(range).catch(() => null)
  ]);
  return {
    source: metrics?.source || unavailable,
    metrics: metrics ? fields(['rate', 'requests', 'error', 'p50', 'p95', 'p99'], metrics.metrics) : null,
    logSource: recent ? { state: 'available', observedAt: recent.observedAt } : unavailable,
    events: recent?.events.slice(0, limit) || []
  };
}

const controllers = {
  overview: controller(getMetrics),
  topology: controller(getTopology),
  services: controller(async () => {
    const { services, observedAt } = await getHealth();
    return { services, observedAt };
  }),
  instances: controller(async (range) => {
    const { nodes, observedAt, source } = await getTopology(range);
    return { instances: nodes.filter((node) => ['gateway', 'api1', 'api2'].includes(node.id)), observedAt, source };
  }),
  metrics: controller(getMetrics),
  traffic: controller(getTraffic),
  cache: controller(async (range) => {
    const { metrics, source } = await getMetrics(range);
    return { source, metrics: fields(['hit', 'cacheLookups', 'redisOperations', 'redisErrors', 'cacheHits', 'cacheMisses'], metrics),
      policy: { enabled: env.cacheEnabled, ttlSeconds: env.cacheTtlSeconds, invalidation: env.cacheInvalidationEnabled } };
  }),
  'rate-limits': controller(async (range) => {
    const { metrics, blockedByService, blockedReasons, source } = await getMetrics(range);
    return { source, metrics: fields(['blockedCount', 'blockedRate', 'allowedCount'], metrics), blockedByService, blockedReasons,
      policy: { enabled: env.rateLimitEnabled, algorithm: env.rateLimitAlgorithm,
        limit: env.rateLimitLimit, windowMs: env.rateLimitWindowMs } };
  }),
  health: controller(async () => {
    const { nodes, observedAt, profile } = await getHealth();
    return { nodes, observedAt, profile };
  }),
  timeseries: controller(getTimeseries)
};

module.exports = { controllers };
