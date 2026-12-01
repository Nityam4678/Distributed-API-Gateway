const { buildHealthPayload } = require('../../health/health.service');
const { cached } = require('../utilities/cache');
const { compose, gatewayTargets, knownServices, nodes, edges, probes } = require('../utilities/deployment');
const env = require('../../../config/env');

const gatewayStatus = { ok: 'healthy', degraded: 'degraded', offline: 'offline' };

async function probe(url, readJson = false) {
  if (!url) return { status: 'undeployed' };
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1700), redirect: 'manual',
      headers: { Accept: 'application/json' } });
    if (readJson && (response.ok || response.status === 503)) {
      const { data } = await response.json().catch(() => ({}));
      if (data && Object.hasOwn(gatewayStatus, data.status)) {
        return { status: gatewayStatus[data.status], dependencies: data.dependencies };
      }
      return { status: 'unknown' };
    }
    await response.body?.cancel();
    return { status: response.ok ? 'healthy' : response.status >= 500 ? 'degraded' : 'unknown' };
  } catch {
    return { status: 'offline' };
  }
}

function dependencyStatus(gateways, dependency) {
  const readings = gateways.map(({ dependencies }) => dependencies?.[dependency]?.status)
    .filter((status) => status === 'up' || status === 'down');
  if (!readings.length) return 'unknown';
  if (readings.every((status) => status === 'down')) return 'offline';
  return readings.every((status) => status === 'up') ? 'healthy' : 'degraded';
}

const getHealth = cached(async (remote) => {
  const [gateways, storage, services] = await Promise.all([
    Promise.all(gatewayTargets.map(async ({ instance, target, id }) => {
      if (!remote && instance === env.instanceName) {
        try {
          const data = await buildHealthPayload();
          return { id, status: gatewayStatus[data.status] || 'unknown', dependencies: data.dependencies };
        } catch {
          return { id, status: 'unknown' };
        }
      }
      return { id, ...await probe('http://' + target + '/health', true) };
    })),
    Promise.all(Object.entries(probes).map(async ([id, url]) => ({ id, ...await probe(url) }))),
    Promise.all(knownServices.map(async ({ id, prefix, requiresAuth, rateLimited, bundled, deployed, probe: url }) => {
      const observed = url ? (await probe(url)).status : 'unknown';
      return { id, prefix, requiresAuth, rateLimited, bundled,
        status: !deployed && observed === 'offline' ? 'undeployed' : observed };
    }))
  ]);
  const statuses = new Map([...gateways, ...storage, ...services].map(({ id, status }) => [id, status]));
  statuses.set('redis', dependencyStatus(gateways, 'redis'));
  statuses.set('mongodb', dependencyStatus(gateways, 'mongodb'));
  return {
    observedAt: new Date().toISOString(),
    profile: compose ? 'compose' : 'local',
    services,
    nodes: nodes.map((node) => ({ ...node, status: statuses.get(node.id) || 'unknown' })),
    edges
  };
}, 8000);

module.exports = { getHealth };
