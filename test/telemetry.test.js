const assert = require('node:assert/strict');
const { randomBytes, randomUUID, createHmac } = require('node:crypto');
const { createRequire } = require('node:module');
const { once } = require('node:events');
const http = require('node:http');
const test = require('node:test');
const { setTimeout: delay } = require('node:timers/promises');
const { Server } = require('socket.io');

Object.assign(process.env, {
  NODE_ENV: 'test',
  JWT_SECRET: randomBytes(32).toString('hex'),
  INSTANCE_NAME: 'gateway',
  OBSERVABILITY_PROFILE: 'compose',
  API_PREFIX: '/api/v1',
  TELEMETRY_ENABLED: 'true',
  TELEMETRY_SAMPLE_RATE: '1',
  CACHE_ENABLED: 'true',
  RATE_LIMIT_ENABLED: 'true', TRAFFIC_LAB_ENABLED: 'true', TRAFFIC_LAB_LOCAL_ENV: 'true',
  TRAFFIC_LAB_KEY: randomBytes(32).toString('hex')
});

const { sanitizeEvent, batchSize, channel, path } = require('../src/modules/telemetry/protocol');
const publisher = require('../src/modules/telemetry/publisher');
const { attachRelay } = require('../src/modules/telemetry/relay');
const { statusObserver } = require('../src/modules/telemetry/health-observer');
const { signAccessToken } = require('../src/common/security/jwt');
const { authorizeSocket, allowedOrigins } = require('../src/modules/telemetry/authorization');
const User = require('../src/modules/auth/models/user.model');
const { io } = createRequire(require.resolve('../frontend/package.json'))('socket.io-client');

function received(gatewayInstance, service = 'catalog') {
  return {
    version: 1, eventId: randomUUID(), timestamp: Date.now(), type: 'request.received',
    requestId: randomUUID(), sequence: 1, gatewayInstance, service, method: 'GET',
    route: '/api/v1/' + service, stage: 'gateway', sourceNode: null,
    destinationNode: gatewayInstance, statusCode: null, durationMs: 0
  };
}

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port;
}

async function waitFor(expect, milliseconds = 4000) {
  const deadline = Date.now() + milliseconds;
  while (Date.now() < deadline) {
    if (expect()) return;
    await delay(10);
  }
  assert.ok(expect(), 'Expected telemetry did not arrive');
}

test('validates event version, route, trusted gateway, paths, and strips unsanctioned metadata', () => {
  const event = received('api1');
  assert.deepEqual(sanitizeEvent({ ...event, password: 'private', body: { email: 'private' } }), event);
  assert.equal(sanitizeEvent({ ...event, version: 2 }), null);
  assert.equal(sanitizeEvent({ ...event, gatewayInstance: 'forged' }), null);
  assert.equal(sanitizeEvent({ ...event, route: event.route + '?token=secret' }), null);
  assert.equal(sanitizeEvent({ ...event, requestId: 'client-header' }), null);
  assert.equal(sanitizeEvent({ ...event, type: 'proxy.started', stage: 'proxy', destinationNode: 'mongodb' }), null);
});

test('publisher bounds batches, counts drops, and drains after reconnection', async () => {
  const drops = {};
  const batches = [];
  let subscribers = 1;
  const redis = {
    isReady: false,
    async publish(name, payload) {
      assert.equal(name, channel);
      batches.push(JSON.parse(payload));
      return subscribers;
    }
  };
  const sender = publisher.makePublisher(redis, {
    capacity: batchSize + 2,
    count(reason, n) { drops[reason] = (drops[reason] || 0) + n; }
  });
  sender.enqueue(received('gateway'));
  redis.isReady = true;
  for (let i = 0; i < batchSize + 4; i++) sender.enqueue(received('gateway'));
  await sender.flush();
  subscribers = 0;
  await sender.flush();
  sender.close();
  assert.deepEqual(batches.map((batch) => batch.length), [batchSize, 2]);
  assert.deepEqual(drops, { redis_unavailable: 1, queue_full: 2, no_subscribers: 2 });
});

test('health observer publishes transitions from actual readings without replaying its baseline', async () => {
  const events = [];
  let status = 'healthy';
  const observer = statusObserver(async (remote) => {
    assert.equal(remote, true);
    return { nodes: [{ id: 'catalog', status }], observedAt: new Date().toISOString() };
  }, (event) => events.push(sanitizeEvent(event)));
  await observer.check();
  status = 'offline';
  await observer.check();
  await observer.check();
  observer.stop();
  assert.equal(events.length, 1);
  assert.equal(events[0].destinationNode, 'catalog');
  assert.equal(events[0].previousStatus, 'healthy');
  assert.equal(events[0].status, 'offline');
});

test('real Socket.IO sessions authorize, filter, deduplicate, and receive all three publishers', { timeout: 15000 }, async (t) => {
  const adminId = '507f1f77bcf86cd799439011';
  t.mock.method(User, 'findById', async (id) => ({ _id: id, role: id === adminId ? 'admin' : 'user', isActive: true }));
  const token = signAccessToken({ type: 'access' }, { subject: adminId });
  const regular = signAccessToken({ role: 'admin' }, { subject: '507f1f77bcf86cd799439012' });
  const refresh = signAccessToken({ type: 'refresh' }, { subject: adminId });
  const origins = allowedOrigins('http://nexus.test,*');
  const server = http.createServer();
  const socketServer = new Server(server, {
    path, transports: ['websocket'], allowRequest: (req, done) => done(null, origins.has(req.headers.origin))
  });
  let ready = true;
  const relay = attachRelay(socketServer, { authorize: authorizeSocket, revalidate: async () => true, redisReady: () => ready });
  const clients = [];
  t.after(async () => {
    clients.forEach((client) => client.disconnect());
    relay.close();
    await new Promise((resolve) => socketServer.close(resolve));
  });
  const base = await listen(server);

  function connect(auth, origin = 'http://nexus.test') {
    const client = io(base, { path, autoConnect: false, transports: ['websocket'], auth: { token: auth },
      extraHeaders: { Origin: origin }, reconnection: false, timeout: 2000 });
    clients.push(client);
    return client;
  }

  async function denied(auth, origin, code) {
    const client = connect(auth, origin);
    const error = once(client, 'connect_error');
    client.connect();
    const [failure] = await error;
    if (code) assert.equal(failure.data?.code, code);
    assert.equal(client.connected, false);
  }

  await denied(token, 'http://untrusted.test');
  await denied(regular, undefined, 'forbidden');
  await denied(refresh, undefined, 'forbidden');
  await denied('', undefined, 'forbidden');

  const client = connect(token);
  const rows = [];
  client.on('telemetry:events', (packet, ack) => {
    rows.push(...packet.events);
    ack();
  });
  const connected = once(client, 'connect');
  client.connect();
  await connected;
  const initial = received('gateway');
  relay.ingest(initial);
  await delay(100);
  assert.equal(rows.length, 0);
  const options = await client.timeout(1000).emitWithAck('telemetry:subscribe', { services: ['catalog'] });
  assert.equal(options.ok, true);
  await waitFor(() => rows.length === 1);

  const publishers = ['gateway', 'api1', 'api2'].map((id) => {
    const event = received(id);
    const sender = publisher.makePublisher({
      isReady: true,
      async publish(name, payload) {
        assert.equal(name, channel);
        relay.receive(payload);
        relay.receive(payload);
        return 1;
      }
    });
    sender.enqueue(event);
    sender.enqueue(received(id, 'orders'));
    return sender;
  });

  await Promise.all(publishers.map((sender) => sender.flush()));
  await waitFor(() => rows.length === 4);
  assert.deepEqual(new Set(rows.slice(1).map(({ gatewayInstance }) => gatewayInstance)), new Set(['gateway', 'api1', 'api2']));
  assert.ok(rows.every(({ service }) => service === 'catalog'));
  assert.equal(relay.status().duplicate, 6);

  ready = false;
  const [status] = await once(client, 'telemetry:status');
  assert.equal(status.redisReady, false);
  const invalid = await client.timeout(1000).emitWithAck('telemetry:subscribe', { services: ['https://private.test'] });
  assert.equal(invalid.code, 'invalid_filter');

  client.disconnect();
  ready = true;
  const reconnected = once(client, 'connect');
  const replay = once(client, 'telemetry:events');
  client.connect();
  await reconnected;
  await client.timeout(1000).emitWithAck('telemetry:subscribe', { services: ['catalog'] });
  const [snapshot] = await replay;
  assert.equal(snapshot.replay, true);
  assert.equal(snapshot.events.length, 4);
  assert.equal(new Set(snapshot.events.map(({ eventId }) => eventId)).size, 4);
});

test('gateway middleware emits observed fall-through, terminal, rejection, and abort events', { timeout: 15000 }, async (t) => {
  const upstream = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url.includes('upstream-failure')) res.statusCode = 503;
    if (req.url.includes('client-abort')) return;
    res.end(JSON.stringify({ items: [] }));
  });
  const upstreamUrl = await listen(upstream);
  t.after(() => { upstream.closeAllConnections(); upstream.close(); });
  // The deployment module is loaded above for schema validation, but Express reads service targets here.
  const registry = require('../src/gateway/config/service-registry');
  const configured = registry.getRegisteredServices();
  t.mock.method(registry, 'getRegisteredServices', () => configured.map((service) =>
    ['catalog', 'users'].includes(service.name) ? { ...service, target: upstreamUrl } : service));
  const loggerPath = require.resolve('../src/config/logger');
  require.cache[loggerPath] = { exports: { info() {}, error() {}, warn() {} } };
  const limiter = require('../src/gateway/rate-limit');
  t.mock.method(limiter, 'evaluateRateLimit', async ({ identity }) =>
    ({ allowed: identity !== 'blocked', algorithm: 'fixed-window', limit: 2, remaining: 1, retryAfter: 10 }));
  const cache = require('../src/gateway/cache');
  t.mock.method(cache, 'getCachedResponse', async ({ originalUrl }) => {
    if (originalUrl.includes('cache-error')) throw new Error('Redis test failure');
    return originalUrl.includes('/hit')
      ? { hit: true, cacheKey: 'fixture', payload: { statusCode: 200, body: { items: [] } } }
      : { hit: false, cacheKey: 'fixture', payload: null };
  });
  t.mock.method(cache, 'setCachedResponse', async () => {});
  const Log = require('../src/modules/logging/models/log.model');
  t.mock.method(Log, 'create', async () => {});
  let events = [];
  const sampler = t.mock.method(publisher, 'samplePublisher', () => (event) => events.push(sanitizeEvent(event)));
  const app = http.createServer(require('../src/app'));
  const base = await listen(app);
  t.after(() => { app.closeAllConnections(); app.close(); });

  async function call(route, headers) {
    events = [];
    const response = await fetch(base + '/api/v1/' + route, { headers });
    await response.text();
    await waitFor(() => events.at(-1)?.type === 'request.completed');
    assert.ok(events.every(Boolean));
    assert.equal(new Set(events.map(({ requestId }) => requestId)).size, 1);
    assert.deepEqual(events.map(({ sequence }) => sequence), events.map((_, i) => i + 1));
    return { status: response.status, types: events.map(({ type }) => type) };
  }
  assert.deepEqual(await call('catalog/hit?secret=private', { 'x-request-id': 'private header', 'x-api-server': 'forged' }), {
    status: 200, types: ['request.received', 'rate_limit.allowed', 'cache.hit', 'request.completed']
  });
  assert.doesNotMatch(JSON.stringify(events), /private|secret|forged/);
  assert.deepEqual((await call('catalog/miss')).types,
    ['request.received', 'rate_limit.allowed', 'cache.miss', 'proxy.started', 'proxy.completed', 'request.completed']);
  assert.ok((await call('catalog/cache-error')).types.includes('cache.error'));
  const proof = createHmac('sha256', process.env.TRAFFIC_LAB_KEY).update('nexus-rate-limit:blocked').digest('hex');
  assert.deepEqual(await call('catalog/limit', { 'x-load-test-id': 'blocked', 'x-nexus-lab-proof': proof }), {
    status: 429, types: ['request.received', 'rate_limit.blocked', 'request.completed']
  });
  assert.equal(events.at(-1).stage, 'rate_limit');
  assert.deepEqual(await call('users/protected'), {
    status: 401, types: ['request.received', 'auth.failed', 'request.completed']
  });
  const token = signAccessToken({}, { subject: '507f1f77bcf86cd799439011' });
  assert.ok((await call('users/protected', { Authorization: 'Bearer ' + token })).types.includes('auth.success'));
  const failure = await call('catalog/upstream-failure');
  assert.equal(failure.status, 503);
  assert.ok(failure.types.includes('proxy.failed'));

  events = [];
  const abort = new AbortController();
  const abandoned = fetch(base + '/api/v1/catalog/client-abort', { signal: abort.signal }).catch(() => {});
  await waitFor(() => events.some((event) => event?.type === 'proxy.started'));
  abort.abort();
  await abandoned;
  await waitFor(() => events.some((event) => event?.type === 'request.aborted'));
  assert.equal(events.filter((event) => event?.type === 'request.aborted').length, 1);

  await new Promise((resolve) => { upstream.closeAllConnections(); upstream.close(resolve); });
  const transportFailure = await call('catalog/miss');
  assert.equal(transportFailure.status, 504);
  assert.ok(transportFailure.types.includes('proxy.failed'));
  const failed = events.find(({ type }) => type === 'proxy.failed');
  assert.equal(failed.sourceNode, 'gateway');
  assert.equal(failed.destinationNode, null);

  // A telemetry sink can throw or disappear without changing a normal response.
  sampler.mock.mockImplementation(() => () => { throw new Error('Relay unavailable'); });
  assert.equal((await fetch(base + '/api/v1/catalog/hit')).status, 200);
  sampler.mock.mockImplementation(() => null);
  assert.equal((await fetch(base + '/api/v1/catalog/hit')).status, 200);
});
