const { performance } = require('node:perf_hooks');
const { scope, gateways } = require('./config');

async function probeReport(config, id, ordinal, signal, send = fetch) {
  const options = { redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]) };
  const dependency = config.target === 'redis' || config.target === 'mongodb';
  const health = dependency ? `http://${scope}:3000/health` : config.target === 'catalog'
    ? 'http://catalog-service:4003/health' : `http://${config.target}:3000/health`;
  const start = performance.now();
  const checks = await Promise.all([
    send(`http://nginx/api/v1/catalog?nexus_probe=${id}-${ordinal}`, options).then(async (res) => {
      const gateway = res.headers.get('x-nexus-observed-gateway');
      await res.arrayBuffer();
      return { status: res.status, gateway: gateways.includes(gateway) ? gateway : null, ms: performance.now() - start };
    }).catch(() => ({ status: null, gateway: null, ms: performance.now() - start })),
    send(health, options).then(async (res) => {
      if (dependency) {
        const payload = await res.json();
        const state = payload.data?.dependencies?.[config.target]?.status;
        return state === 'up' ? true : state === 'down' ? false : null;
      }
      await res.body?.cancel();
      return res.ok;
    }).catch(() => dependency ? null : false)
  ]);
  return { ...checks[0], healthy: checks[1], at: Date.now() };
}

function summarize(samples) {
  const errors = samples.filter(({ status }) => status == null || status >= 500).length;
  const latencies = samples.filter(({ status }) => status != null).map(({ ms }) => ms).sort((a, b) => a - b);
  const gatewayResponses = Object.fromEntries(gateways.map((id) => [id, samples.filter(({ gateway }) => gateway === id).length]));
  const healthChecks = samples.filter(({ healthy }) => healthy != null);
  return { requests: samples.length, errors, errorRate: samples.length ? 100 * errors / samples.length : null,
    p95Ms: latencies[Math.ceil(.95 * latencies.length) - 1] ?? null, gatewayResponses,
    unknownGateway: samples.filter(({ gateway }) => !gateway).length,
    healthyChecks: healthChecks.filter(({ healthy }) => healthy).length, healthChecks: healthChecks.length };
}

module.exports = { probeReport, summarize };
