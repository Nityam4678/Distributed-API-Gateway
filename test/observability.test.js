const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { randomBytes } = require('node:crypto');
const { Duplex } = require('node:stream');

const adminId = '507f1f77bcf86cd799439011';
const userId = '507f1f77bcf86cd799439012';

function request(server, path, headers = {}) {
  // Drive Node's HTTP parser and the complete Express stack without opening network sockets.
  return new Promise((resolve, reject) => {
    const output = [];
    const socket = new Duplex({
      read() {},
      write(chunk, encoding, callback) { output.push(Buffer.from(chunk)); callback(); }
    });
    const deadline = setTimeout(() => {
      socket.destroy();
      reject(new Error('HTTP test request timed out'));
    }, 6500);
    socket.remoteAddress = '127.0.0.1';
    socket.setTimeout = () => socket;
    socket.destroySoon = () => socket.end();
    socket.on('error', (error) => {
      clearTimeout(deadline);
      reject(error);
    });
    socket.on('finish', () => {
      clearTimeout(deadline);
      const message = Buffer.concat(output).toString();
      const [head, ...body] = message.split('\r\n\r\n');
      const [first, ...fields] = head.split('\r\n');
      const responseHeaders = new Headers();
      for (const field of fields) {
        const colon = field.indexOf(':');
        responseHeaders.append(field.slice(0, colon), field.slice(colon + 1).trim());
      }
      resolve(new Response(body.join('\r\n\r\n'), { status: Number(first.split(' ')[1]), headers: responseHeaders }));
    });
    server.emit('connection', socket);
    const fields = Object.entries(headers).map(([key, value]) => key + ': ' + value + '\r\n').join('');
    socket.push('GET ' + path + ' HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n' + fields + '\r\n');
  });
}

test('Phase 3 observability HTTP API', async (t) => {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    JWT_SECRET: randomBytes(32).toString('hex'),
    INSTANCE_NAME: 'gateway',
    API_PREFIX: '/api/v1',
    CACHE_ENABLED: 'false',
    RATE_LIMIT_ENABLED: 'false',
    OBSERVABILITY_PROFILE: 'compose',
    PROMETHEUS_URL: 'http://prometheus:9090',
    CATALOG_SERVICE_URL: 'http://catalog-service:4003',
    AUTH_SERVICE_URL: 'http://auth-service:4001',
    USER_SERVICE_URL: 'http://user-service:4002',
    ORDER_SERVICE_URL: 'http://order-service:4004',
    PAYMENT_SERVICE_URL: 'http://payment-service:4005'
  });

  // Keep real Express routing, token verification and metrics, and substitute only external services.
  const loggerPath = require.resolve('../src/config/logger');
  require.cache[loggerPath] = { exports: { info() {}, error() {}, warn() {} } };
  const User = require('../src/modules/auth/models/user.model');
  const Log = require('../src/modules/logging/models/log.model');
  const env = require('../src/config/env');
  const mongoose = require('mongoose');
  const { signAccessToken } = require('../src/common/security/jwt');
  const { getMetrics } = require('../src/modules/monitoring/metrics');
  mongoose.connection.readyState = 1;
  t.after(() => { mongoose.connection.readyState = 0; });
  let authUnavailable = false;
  t.mock.method(User, 'findById', async (id) => {
    if (authUnavailable) throw new Error('Authentication store disconnected');
    return [adminId, userId].includes(id)
      ? { _id: id, role: id === adminId ? 'admin' : 'user', isActive: true }
      : null;
  });
  const written = [];
  t.mock.method(Log, 'create', async (row) => written.push(row));
  let logProjection;
  let logUnavailable = false;
  t.mock.method(Log, 'find', () => {
    const chain = {
      select(fields) { logProjection = fields; return this; },
      sort() { return this; },
      limit() { return this; },
      maxTimeMS() { return this; },
      async lean() {
        if (logUnavailable) throw new Error('private logs failure');
        return [
          { _id: '7', timestamp: new Date(), status: 200, method: 'GET', observedRoute: '/api/v1/catalog',
            url: '/api/v1/catalog/42?token=hidden-token', instance: 'gateway', ip: '192.0.2.5', latencyMs: 19, cacheHit: true },
          { _id: '8', timestamp: new Date(), status: 429, method: 'GET',
            url: '/api/v1/users/42?token=hidden-token', instance: 'unrecognized', latencyMs: 4 }
        ];
      }
    };
    return chain;
  });

  const replies = [];
  let prometheusMode = 'ok';
  function instant(key, value, labels = {}) {
    return { metric: { nexus_metric: key, ...labels }, value: [Date.now() / 1000, value] };
  }
  const appTargets = ({ id, target }) => ({ instance: target, gateway_node: id });
  t.mock.method(globalThis, 'fetch', async (raw, options) => {
    const uri = new URL(raw);
    if (uri.hostname === 'catalog-service') return Response.json({ status: 'ok' });
    if (uri.hostname === 'prometheus' && uri.pathname.startsWith('/api/')) {
      const parameters = options.body;
      assert.equal(options.method, 'POST');
      assert.ok(parameters instanceof URLSearchParams);
      replies.push(parameters);
      assert.equal(parameters.get('timeout'), '1500ms');
      assert.ok(options.signal instanceof AbortSignal);
      if (prometheusMode === 'timeout') {
        return await new Promise((resolve, reject) => {
          options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
        });
      }
      if (uri.pathname.endsWith('_range')) {
        const start = Number(parameters.get('start'));
        const step = Number(parameters.get('step'));
        return Response.json({ status: 'success', data: { resultType: 'matrix', result: [{
          metric: { nexus_metric: 'rate' }, values: [[start, '1.25'], [start + step * 2, '0']]
        }, {
          metric: { nexus_metric: 'p95' }, values: [[start, 'NaN']]
        }] } });
      }
      const gateway = appTargets({ id: 'gateway', target: 'gateway:3000' });
      const api1 = appTargets({ id: 'api1', target: 'api1:3000' });
      const api2 = appTargets({ id: 'api2', target: 'api2:3000' });
      return Response.json({ status: 'success', data: { resultType: 'vector', result: prometheusMode === 'empty' ? [] : [
        instant('rate', '20'), instant('error', '0'), instant('requests', '500'),
        instant('p50', '18'), instant('p95', '40'), instant('p99', '95'), instant('hit', 'NaN'),
        instant('blockedRate', '0'), instant('cacheLookups', '0'), instant('up', '1', gateway),
        instant('up', '1', api1), instant('up', '0', api2), instant('instanceRate', '15', gateway),
        instant('instanceRate', '5', api1), instant('instanceMemory', '1024', gateway),
        instant('instanceCpu', '3.25', gateway)
      ] } });
    }
    if (uri.hostname === 'api1') return Response.json({ data: { status: 'degraded', dependencies: {
      mongodb: { status: 'up' }, redis: { status: 'down' }
    } } }, { status: 503 });
    if (uri.hostname === 'user-service') return new Response(null, { status: 404 });
    if (['nginx', 'prometheus', 'grafana'].includes(uri.hostname)) return new Response(null, { status: 200 });
    throw new TypeError('Configured target was unreachable');
  });

  const proxyPath = require.resolve('http-proxy-middleware');
  require.cache[proxyPath] = {
    exports: {
      ...require('http-proxy-middleware'),
      createProxyMiddleware: ({ target }) => (req, res) => {
        assert.equal(target, 'http://catalog-service:4003');
        res.json({ items: [] });
      }
    }
  };
  const server = http.createServer(require('../src/app'));
  const admin = signAccessToken({ type: 'access' }, { subject: adminId });
  const normal = signAccessToken({ role: 'admin' }, { subject: userId });
  const refresh = signAccessToken({ type: 'refresh' }, { subject: adminId });
  function call(path, token = admin) {
    return request(server, '/api/v1/observability' + path, token ? { Authorization: 'Bearer ' + token } : {});
  }
  const paths = ['/overview', '/topology', '/services', '/instances', '/metrics', '/traffic',
    '/cache', '/rate-limits', '/health', '/timeseries'];

  await t.test('each endpoint enforces DB-backed monitoring permission', async () => {
    for (const path of paths) {
      assert.equal((await call(path, null)).status, 401);
      assert.equal((await call(path, normal)).status, 403);
    }
    assert.equal((await call('/metrics', refresh)).status, 401);
    assert.equal((await call('/overview', 'invalid')).status, 401);
    authUnavailable = true;
    try {
      assert.equal((await call('/overview')).status, 503);
    } finally {
      authUnavailable = false;
    }
    assert.equal(replies.length, 0);
    const secret = env.jwtSecret;
    env.jwtSecret = 'change-me-in-production';
    try {
      assert.equal((await call('/metrics')).status, 503);
    } finally {
      env.jwtSecret = secret;
    }
  });

  await t.test('query validation, summary, and per-target metrics', async () => {
    for (const path of ['/overview?range=1h&range=24h', '/timeseries?range=2d', '/metrics?query=up',
      '/traffic?limit=101', '/traffic?limit[x]=20', '/health?range=1h']) {
      assert.equal((await call(path)).status, 400);
    }
    const response = await call('/overview');
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    const { data } = await response.json();
    assert.equal(data.metrics.rate, 20);
    assert.equal(data.metrics.error, 0);
    assert.equal(data.metrics.hit, null);
    assert.equal(data.metrics.p99, 95);
    assert.equal(data.source.partial, true);
    assert.equal(data.instances[0].trafficShare, 75);
    assert.equal(data.instances[1].trafficShare, 25);
    assert.equal(data.instances[2].rate, null);
    const expression = replies[0].get('query');
    assert.match(expression, /histogram_quantile\(0\.99,/);
    assert.match(expression, /sum by \(le\)\(\(rate\(gateway_http_request_latency_ms_bucket/);
    assert.match(expression, /increase\(gateway_http_requests_total.*\[1h\]/);
    assert.match(expression, / > 0/);
    assert.doesNotMatch(expression, /exported_instance/);
    const [metrics, cache, limits] = await Promise.all(['/metrics', '/cache', '/rate-limits'].map(async (path) => (await call(path)).json()));
    assert.equal(metrics.data.metrics.requests, 500);
    assert.equal(cache.data.metrics.cacheLookups, 0);
    assert.equal(limits.data.metrics.blockedRate, 0);
    assert.equal(replies.length, 1);
  });

  await t.test('health and topology report actual responses with no internal URLs', async () => {
    const { data } = await (await call('/topology')).json();
    const nodes = Object.fromEntries(data.nodes.map((node) => [node.id, node]));
    assert.equal(data.nodes.length, 14);
    assert.equal(data.edges.length, 29);
    assert.equal(nodes.catalog.status, 'healthy');
    assert.equal(nodes.api1.status, 'degraded');
    assert.equal(nodes.api2.status, 'offline');
    assert.equal(nodes.auth.status, 'undeployed');
    assert.equal(nodes.users.status, 'unknown');
    assert.equal(nodes.gateway.metrics.cpu, 3.25);
    assert.equal(nodes.mongodb.status, 'healthy');
    assert.equal(nodes.redis.status, 'offline');
    assert.doesNotMatch(JSON.stringify(data), /https?:\/\/|private|dependencies/);
    const services = await (await call('/services')).json();
    const instances = await (await call('/instances')).json();
    assert.equal(services.data.services.length, 5);
    assert.equal(instances.data.instances.length, 3);
    assert.equal((await call('/health')).status, 200);
  });

  await t.test('bounded timeseries preserves missing and zero samples', async () => {
    const { data } = await (await call('/timeseries?range=6h')).json();
    assert.equal(data.points.length, 361);
    assert.equal(data.step, 60);
    assert.equal(data.points[0].rate, 1.25);
    assert.equal(data.points[0].p95, null);
    assert.equal(data.points[1].rate, null);
    assert.equal(data.points[2].rate, 0);
  });

  await t.test('traffic output uses sanitized routes and exposes independent source status', async () => {
    const { data } = await (await call('/traffic?limit=2')).json();
    assert.equal(data.events[0].path, '/api/v1/catalog');
    assert.equal(data.events[0].cacheHit, true);
    assert.equal(data.events[1].path, '/api/v1/users');
    assert.equal(data.events[1].instance, null);
    assert.doesNotMatch(JSON.stringify(data), /hidden-token|192\.0\.2\.5/);
    assert.doesNotMatch(logProjection, /meta|\bip\b|requestId|\buser\b/);
    logUnavailable = true;
    prometheusMode = 'empty';
    const result = await (await call('/traffic?range=6h')).json();
    assert.equal(result.data.source.state, 'no-samples');
    assert.equal(result.data.logSource.state, 'unavailable');
    logUnavailable = false;
  });

  await t.test('Prometheus timeout fails metrics without taking health offline', async () => {
    prometheusMode = 'timeout';
    const response = await call('/metrics?range=24h');
    assert.equal(response.status, 503);
    const data = await response.json();
    assert.equal(data.message, 'Prometheus metrics are unavailable');
    assert.equal(data.stack, null);
    assert.equal((await call('/health')).status, 200);
  });

  await t.test('existing health, metrics and catalog routes remain available', async () => {
    assert.equal((await request(server, '/api/v1/catalog', { 'x-api-server': 'forged-instance' })).status, 200);
    assert.equal((await request(server, '/health')).status, 503);
    assert.equal((await request(server, '/api/v1/unknown/unique-value?token=hidden-test-value')).status, 404);
    const response = await request(server, '/metrics');
    assert.equal(response.status, 200);
    const metrics = await getMetrics();
    assert.match(metrics, /route="\/api\/v1\/catalog",status_code="200",instance="gateway"/);
    assert.match(metrics, /gateway_process_cpu_percent\{instance="gateway"\} \d/);
    assert.doesNotMatch(metrics, /forged-instance|hidden-test-value|unique-value/);
    assert.equal(written.find((item) => item.observedRoute === '/api/v1/catalog').instance, 'gateway');
  });
});
