const env = require('../../../config/env');
const { getRegisteredServices } = require('../../../gateway/config/service-registry');

const compose = process.env.OBSERVABILITY_PROFILE === 'compose';
const prometheusUrl = process.env.PROMETHEUS_URL || (compose ? 'http://prometheus:9090' : 'http://127.0.0.1:9090');

function url(value) {
  try {
    const result = new URL(value);
    return ['http:', 'https:'].includes(result.protocol) && !result.username && !result.password &&
      !result.search && !result.hash ? result : null;
  } catch {
    return null;
  }
}

function endpoint(base, path) {
  return new URL(base.replace(/\/$/, '') + path).href;
}

const gatewayTargets = compose
  ? ['gateway', 'api1', 'api2'].map((id) => ({ id, instance: id, target: id + ':3000' }))
  : [{ id: 'gateway', instance: env.instanceName, target: process.env.OBSERVABILITY_LOCAL_SCRAPE_TARGET || 'localhost:' + env.port }];

const defaultTargets = {
  auth: ['auth-service', 4001], users: ['user-service', 4002], catalog: ['catalog-service', 4003],
  orders: ['order-service', 4004], payments: ['payment-service', 4005]
};
const knownServices = getRegisteredServices().map((service) => {
  const target = url(service.target);
  const [hostname, port] = defaultTargets[service.name] || [];
  const defaultPlaceholder = target && Number(target.port) === port &&
    [hostname, 'localhost', '127.0.0.1', '[::1]'].includes(target.hostname);
  const bundled = compose && service.name === 'catalog' && target?.hostname === 'catalog-service';
  const probe = url(process.env['OBSERVABILITY_' + service.name.toUpperCase() + '_HEALTH_URL']);
  const deployed = Boolean(bundled || probe || (target && !defaultPlaceholder));
  return {
    id: service.name,
    prefix: env.apiPrefix + service.prefix,
    requiresAuth: service.requiresAuth,
    rateLimited: service.rateLimited,
    bundled,
    deployed,
    probe: probe?.href || (target ? endpoint(target.href, '/health') : null)
  };
});

function infrastructureProbe(id, fallback) {
  return url(process.env['OBSERVABILITY_' + id.toUpperCase() + '_HEALTH_URL'] || fallback)?.href || null;
}

const probes = {
  nginx: infrastructureProbe('nginx', compose ? 'http://nginx/nginx-health' : null),
  prometheus: infrastructureProbe('prometheus', url(prometheusUrl) ? endpoint(prometheusUrl, '/-/ready') : null),
  grafana: infrastructureProbe('grafana', compose ? 'http://grafana:3000/api/health' : null)
};

const nodes = [
  { id: 'clients', instance: 'External clients', origin: 'external' },
  { id: 'nginx', instance: 'nginx', origin: 'deployment' },
  ...gatewayTargets.map(({ id, instance }) => ({ id, instance, origin: 'deployment' })),
  { id: 'redis', instance: 'redis', origin: 'deployment' },
  { id: 'mongodb', instance: 'mongodb', origin: 'deployment' },
  ...knownServices.map(({ id, bundled }) => ({
    id, instance: defaultTargets[id]?.[0] || id, origin: bundled ? 'deployment' : 'registry'
  })),
  { id: 'prometheus', instance: 'prometheus', origin: 'deployment' },
  { id: 'grafana', instance: 'grafana', origin: 'deployment' }
];

function link(from, to, kind) {
  return { id: from + '~' + to, from, to, kind };
}

const edges = [
  ...(probes.nginx ? [link('clients', 'nginx', 'Ingress')] : []),
  ...(probes.grafana ? [link('grafana', 'prometheus', 'Monitoring')] : []),
  ...gatewayTargets.flatMap(({ id }) => [
    link(probes.nginx ? 'nginx' : 'clients', id, 'Ingress'),
    link('prometheus', id, 'Monitoring'),
    link(id, 'redis', 'Storage'),
    link(id, 'mongodb', 'Storage'),
    ...knownServices.map((service) => link(id, service.id, 'Upstream'))
  ])
];

function gatewayForTarget(labels) {
  return gatewayTargets.find(({ id, target }) => labels.instance === target && (!labels.gateway_node || labels.gateway_node === id));
}

module.exports = { compose, nodes, edges, probes, gatewayTargets, gatewayForTarget, knownServices, prometheusUrl, url };
