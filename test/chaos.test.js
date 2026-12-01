const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const { once } = require('node:events');
const { randomBytes, randomUUID } = require('node:crypto');
const { setTimeout: pause } = require('node:timers/promises');
const express = require('express');

function directory() { return fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-chaos-')); }
function clean(dir) {
  for (const file of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir, file));
  fs.rmdirSync(dir);
}
const faultDir = directory();
test.after(() => clean(faultDir));
Object.assign(process.env, {
  NODE_ENV: 'test', INSTANCE_NAME: 'gateway', API_PREFIX: '/api/v1', CACHE_ENABLED: 'false', RATE_LIMIT_ENABLED: 'false',
  JWT_SECRET: randomBytes(32).toString('hex'), NEXUS_CHAOS_KEY: randomBytes(32).toString('hex'),
  NEXUS_CHAOS_LOCAL: 'true', NEXUS_CHAOS_MONGO: 'true', NEXUS_CHAOS_DIRECTORY: faultDir, TELEMETRY_ENABLED: 'true'
});
const actor = '507f1f77bcf86cd799439011';
const another = '507f1f77bcf86cd799439012';
const input = { scenario: 'catalog-offline', target: 'catalog', seconds: 5 };

async function listen(t, app) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  return 'http://127.0.0.1:' + server.address().port;
}

async function until(read, expected) {
  for (let i = 0; i < 50; i++) {
    if (await read() === expected) return;
    await pause(30);
  }
  assert.fail('Timed out waiting for ' + expected);
}

test('the HTTP fault lease affects gateway and Catalog health and expires without the coordinator', async (t) => {
  const { writeLease, watchLease, active } = require('../src/modules/chaos/lease');
  const { validate } = require('../src/modules/chaos/config');
  for (const invalid of [{ ...input, cooldown: 1 }, { ...input, target: 'http://example.com' }, { ...input, seconds: 61 },
    { ...input, scenario: '__proto__' }]) assert.throws(() => validate(invalid), { statusCode: 400 });
  writeLease(faultDir, null);
  t.after(watchLease(require('../src/modules/chaos/faults').releaseCatalogDelays));
  const fixture = express();
  fixture.get('/slow', (_req, res) => {
    const timer = setTimeout(() => res.json({ late: true }), 4000);
    res.on('close', () => clearTimeout(timer));
  });
  fixture.use(require('../src/catalog-server'));
  process.env.CATALOG_SERVICE_URL = await listen(t, fixture);
  const logger = require.resolve('../src/config/logger');
  require.cache[logger] = { exports: { info() {}, warn() {}, error() {} } };
  const Log = require('../src/modules/logging/models/log.model');
  t.mock.method(Log, 'create', async () => {});
  const events = [];
  t.mock.method(require('../src/modules/telemetry/publisher'), 'samplePublisher', () => (event) => events.push(event));
  const gateway = await listen(t, require('../src/app'));
  const service = gateway + '/api/v1/catalog';
  let now = Date.now();
  writeLease(faultDir, { ...input, id: randomUUID(), scenario: 'gateway-offline', target: 'gateway', startedAt: now, expiresAt: now + 750 });
  await until(() => Boolean(active('gateway-offline', 'gateway')), true);
  assert.equal((await fetch(service)).status, 503);
  const health = await fetch(gateway + '/health');
  assert.equal((await health.json()).data.status, 'offline');
  assert.ok(events.some(({ type, stage, statusCode }) => type === 'request.completed' && stage === 'gateway' && statusCode === 503));
  await until(async () => (await fetch(service)).status, 200);

  now = Date.now();
  writeLease(faultDir, { ...input, id: randomUUID(), startedAt: now, expiresAt: now + 750 });
  await until(() => Boolean(active(input.scenario, input.target)), true);
  assert.equal((await fetch(process.env.CATALOG_SERVICE_URL + '/health')).status, 503);
  assert.equal((await fetch(service)).status, 503);
  await until(() => Boolean(active(input.scenario, input.target)), false);
  assert.equal((await fetch(service)).status, 200);

  const response = await fetch(service + '/slow');
  assert.equal(response.status, 504);
  assert.ok(events.some(({ type }) => type === 'proxy.failed'));

  now = Date.now();
  writeLease(faultDir, { ...input, id: randomUUID(), scenario: 'catalog-errors', startedAt: now, expiresAt: now + 2000 });
  await until(() => Boolean(active('catalog-errors', 'catalog')), true);
  const upstream = process.env.CATALOG_SERVICE_URL;
  for (const expected of [200, 200, 500, 200]) assert.equal((await fetch(upstream)).status, expected);

  now = Date.now();
  writeLease(faultDir, { ...input, id: randomUUID(), scenario: 'catalog-latency', startedAt: now, expiresAt: now + 3500 });
  await until(() => Boolean(active('catalog-latency', 'catalog')), true);
  const start = performance.now();
  assert.equal((await fetch(upstream)).status, 200);
  assert.ok(performance.now() - start >= 1700);
});

test('TCP fault drops existing connections, refuses new ones, and restores forwarding', async (t) => {
  const server = net.createServer((socket) => socket.pipe(socket));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  let cut = false;
  const { makeRelay } = require('../src/modules/chaos/dependencies');
  const relay = makeRelay({ host: '127.0.0.1', port: server.address().port, localPort: 0 }, () => cut);
  const port = await relay.start();
  t.after(() => relay.stop());
  async function connect() {
    const client = net.connect(port, '127.0.0.1');
    client.on('error', () => {});
    await once(client, 'connect');
    return client;
  }
  const client = await connect();
  client.write('one');
  assert.equal((await once(client, 'data'))[0].toString(), 'one');
  cut = true;
  const closed = once(client, 'close');
  relay.check();
  await closed;
  const blocked = net.connect(port, '127.0.0.1');
  await new Promise((resolve) => { blocked.on('close', resolve); blocked.on('error', () => {}); });
  cut = false;
  const restored = await connect();
  restored.write('back');
  assert.equal((await once(restored, 'data'))[0].toString(), 'back');
  restored.destroy();
});

test('coordinator records measured phases, recovery and actor audit and reloads the report', async (t) => {
  const { createExperiments } = require('../src/modules/chaos/experiments');
  const dir = directory();
  t.after(() => clean(dir));
  let now = Date.now();
  const settings = {
    now: () => now, pause: async (ms) => { now += ms; },
    probe: async () => {
      const active = JSON.parse(fs.readFileSync(path.join(dir, 'active.json'), 'utf8'));
      const fault = active && active.startedAt <= now && now < active.expiresAt;
      return { at: now, status: fault ? 503 : 200, healthy: !fault, gateway: 'api2', ms: fault ? 60 : 15 };
    }
  };
  const coordinator = createExperiments(dir, settings);
  const report = coordinator.start(actor, input);
  assert.throws(() => coordinator.start(another, input), { statusCode: 409 });
  assert.throws(() => coordinator.cancel(another, report.id), { statusCode: 404 });
  await until(() => report.stage, 'completed');
  assert.equal(report.measurements.before.errorRate, 0);
  assert.equal(report.measurements.during.errorRate, 100);
  assert.equal(report.measurements.after.errorRate, 0);
  assert.ok(report.recoveryMs > 0);
  assert.equal(report.audit[0].actor, actor);
  assert.ok(report.audit.some(({ action }) => action === 'recovery_observed'));
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'active.json'), 'utf8')), null);
  const restarted = createExperiments(dir, settings);
  assert.deepEqual(restarted.list(actor)[0].measurements, report.measurements);
});

test('local admin access is enforced on HTTP and cancellation clears the lease', async (t) => {
  const { createExperiments } = require('../src/modules/chaos/experiments');
  const { createWorker } = require('../src/modules/chaos/worker');
  const { registerChaosRoutes } = require('../src/modules/chaos/routes');
  const { authenticateMonitoringToken, requireRole } = require('../src/modules/auth/middlewares/auth.middleware');
  const { signAccessToken } = require('../src/common/security/jwt');
  const User = require('../src/modules/auth/models/user.model');
  t.mock.method(User, 'findById', async (id) => ({ _id: id, role: id === actor ? 'admin' : 'user', isActive: true }));
  const dir = directory();
  t.after(() => clean(dir));
  let now = Date.now();
  const coordinator = createExperiments(dir, {
    now: () => now, pause: async (ms) => { now += ms; },
    probe: async (_config, _id, _ordinal, signal) => {
      const lease = JSON.parse(fs.readFileSync(path.join(dir, 'active.json'), 'utf8'));
      if (lease) await new Promise((resolve) => signal.aborted ? resolve() : signal.addEventListener('abort', resolve, { once: true }));
      return { at: now, status: 200, gateway: 'api2', healthy: true, ms: 1 };
    }
  });
  t.after(() => coordinator.stop());
  const worker = await listen(t, createWorker(coordinator));
  assert.equal((await fetch(worker + '/experiments')).status, 403);
  const app = express();
  app.use(express.json(), authenticateMonitoringToken, requireRole('admin'));
  registerChaosRoutes(app, (url, options) => fetch(worker + new URL(url).pathname, options));
  app.use((error, _req, res, _next) => res.status(error.statusCode || 500).json({ message: error.message }));
  const url = await listen(t, app) + '/chaos/experiments';
  const token = signAccessToken({}, { subject: actor });
  const getOptions = (user, value) => ({ method: 'POST', headers: { Authorization: 'Bearer ' + user, 'content-type': 'application/json' }, body: JSON.stringify(value) });
  assert.equal((await fetch(url, getOptions(signAccessToken({ role: 'admin' }, { subject: another }), input))).status, 403);
  const response = await fetch(url, getOptions(token, input));
  assert.equal(response.status, 202);
  const { data } = await response.json();
  await until(() => coordinator.list(actor)[0].stage, 'during');
  assert.equal((await fetch(`${url}/${data.id}/cancel`, getOptions(token, {}))).status, 200);
  await until(() => coordinator.list(actor)[0].stage, 'cancelled');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'active.json'), 'utf8')), null);
  assert.ok(coordinator.list(actor)[0].audit.some(({ action }) => action === 'cancel_requested'));
});

test('Catalog circuit permits only a single read probe after cooldown', () => {
  const { circuitBreaker } = require('../src/modules/chaos/resilience');
  let now = 1;
  const breaker = circuitBreaker(() => now);
  for (let i = 0; i < 3; i++) breaker('GET')(false);
  assert.equal(breaker('GET'), null);
  now += 3000;
  assert.equal(breaker('POST'), null);
  const probe = breaker('GET');
  assert.equal(breaker('GET'), null);
  probe(true);
  assert.equal(typeof breaker('POST'), 'function');
});
