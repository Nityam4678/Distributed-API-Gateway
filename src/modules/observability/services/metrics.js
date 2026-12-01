const { cached } = require('../utilities/cache');
const { gatewayTargets, gatewayForTarget, knownServices } = require('../utilities/deployment');
const { queryPrometheus, sample } = require('../utilities/prometheus');
const { summary, trend, tagged } = require('../utilities/queries');
const { windows } = require('../validators/query');

const fields = Object.keys(trend);
const summaryKeys = ['rate', 'error', 'p50', 'p95', 'p99', 'hit', 'requests', 'blockedRate',
  'blockedCount', 'cacheLookups', 'redisOperations', 'redisErrors', 'success', 'cacheHits', 'cacheMisses', 'allowedCount'];

function statsSource(hasSamples, partial) {
  return { state: hasSamples ? 'available' : 'no-samples', partial, observedAt: new Date().toISOString() };
}

const getMetrics = cached(async (range) => {
  const { rows, partial } = await queryPrometheus(tagged(summary(range)));
  const metrics = Object.fromEntries(summaryKeys.map((key) => [key, null]));
  const reasons = new Map([['rate_limit', null], ['limiter_unavailable', null]]);
  const byService = new Map(knownServices.map(({ id }) => [id, null]));
  const instances = new Map(gatewayTargets.map(({ id }) => [id, {
    id, up: null, rate: null, requests: null, latency: null, cpu: null, memoryBytes: null, trafficShare: null, error: null
  }]));
  const instanceFields = {
    up: 'up', instanceRate: 'rate', instanceRequests: 'requests', instanceLatency: 'latency',
    instanceCpu: 'cpu', instanceMemory: 'memoryBytes', instanceError: 'error'
  };

  for (const { metric = {}, value } of rows) {
    const key = metric.nexus_metric;
    const parsed = sample(value);
    if (Object.hasOwn(metrics, key)) metrics[key] = parsed;
    if (key === 'blockedReasons' && reasons.has(metric.reason)) reasons.set(metric.reason, parsed);
    if (key === 'blockedByService' && byService.has(metric.service)) byService.set(metric.service, parsed);
    if (Object.hasOwn(instanceFields, key)) {
      const gateway = gatewayForTarget(metric);
      if (gateway) instances.get(gateway.id)[instanceFields[key]] = key === 'up' && parsed !== null ? parsed === 1 : parsed;
    }
  }

  const rowsByInstance = [...instances.values()];
  for (const instance of rowsByInstance) {
    if (instance.rate !== null && metrics.rate > 0) instance.trafficShare = 100 * instance.rate / metrics.rate;
  }
  return {
    range, metrics, blockedReasons: [...reasons].map(([reason, count]) => ({ reason, count })), instances: rowsByInstance, blockedByService: [...byService].map(([id, count]) => ({ id, count })),
    source: statsSource(Object.values(metrics).some((value) => value !== null) ||
      rowsByInstance.some(({ cpu, memoryBytes }) => cpu !== null || memoryBytes !== null),
    partial || rowsByInstance.some(({ up }) => up !== true))
  };
});

const getTimeseries = cached(async (range) => {
  const { seconds, step } = windows[range];
  const end = Math.floor(Date.now() / (step * 1000)) * step;
  const start = end - seconds;
  const { rows, partial } = await queryPrometheus(tagged(trend), { start, end, step });
  const points = Array.from({ length: seconds / step + 1 }, (_, index) => ({
    time: (start + index * step) * 1000,
    ...Object.fromEntries(fields.map((key) => [key, null]))
  }));
  for (const { metric = {}, values = [] } of rows) {
    const key = metric.nexus_metric;
    if (!fields.includes(key)) continue;
    for (const entry of values) {
      const index = (entry[0] - start) / step;
      if (points[index]) points[index][key] = sample(entry);
    }
  }
  return {
    range, step, points,
    source: statsSource(points.some((point) => fields.some((key) => point[key] !== null)), partial)
  };
});

module.exports = { getMetrics, getTimeseries };
