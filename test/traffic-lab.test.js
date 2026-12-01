const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { once, EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { randomBytes, randomUUID } = require('node:crypto');

Object.assign(process.env, {
  NODE_ENV: 'test', INSTANCE_NAME: 'gateway', API_PREFIX: '/api/v1', CACHE_ENABLED: 'false', RATE_LIMIT_ENABLED: 'false',
  JWT_SECRET: randomBytes(32).toString('hex'), TRAFFIC_LAB_KEY: randomBytes(32).toString('hex'),
  TRAFFIC_LAB_ENABLED: 'true', TRAFFIC_LAB_LOCAL_ENV: 'true', TRAFFIC_LAB_LARGE_TESTS: 'false', TELEMETRY_ENABLED: 'true'
});

const operator = '507f1f77bcf86cd799439011';
const another = '507f1f77bcf86cd799439012';
const config = { route: 'catalog', vus: 10, duration: 10, ramp: 2, intervalMs: 50, maxRps: 25 };
const summary = { metrics: {
  http_reqs: { values: { count: 8, rate: 4 } }, successful_requests: { values: { count: 6 } },
  blocked_requests: { values: { count: 1 } }, server_errors: { values: { count: 1 } },
  http_req_duration: { values: { med: 2, 'p(95)': 12, 'p(99)': 15 } }
} };

function directory(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-traffic-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

async function listen(t, app) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  return 'http://127.0.0.1:' + server.address().port;
}

test('approved targets, bounded input, preview, and real gateway authentication', async (t) => {
  const catalogApp = require('express')();
  const upstreamAuthorization = [];
  catalogApp.use((req, res, next) => { upstreamAuthorization.push(req.get('authorization')); next(); });
  catalogApp.use(require('../src/catalog-server'));
  process.env.CATALOG_SERVICE_URL = await listen(t, catalogApp);
  const { validateJob, validatePlayground } = require('../src/modules/traffic-lab/config');
  const { runPlayground } = require('../src/modules/traffic-lab/playground');
  assert.deepEqual(validateJob(config), config);
  for (const change of [{ route: 'https://outside.example' }, { vus: 500 }, { maxRps: 101 }, { target: 'x' }, { ramp: 10 }, { intervalMs: 0 }]) {
    assert.throws(() => validateJob({ ...config, ...change }), { statusCode: 400 });
  }
  for (const input of [
    { route: 'catalog', method: 'POST' }, { route: 'catalog', method: 'GET', query: { url: '//outside.example' } },
    { route: 'catalog', method: 'GET', query: { page: '0' } }, { route: 'echo', method: 'POST', body: { message: 'a', url: 'x' } },
    { route: 'echo', method: 'POST', token: 'x\ny', body: { message: 'a' } },
    { route: 'catalog', method: 'GET', url: 'http://outside.example' }, { route: 'catalog', method: 'GET', token: 'a.b.c' }
  ]) assert.throws(() => validatePlayground(input), { statusCode: 400 });

  const logger = require.resolve('../src/config/logger');
  require.cache[logger] = { exports: { info() {}, warn() {}, error() {} } };
  const Log = require('../src/modules/logging/models/log.model');
  t.mock.method(Log, 'create', async () => {});
  const events = [];
  t.mock.method(require('../src/modules/telemetry/publisher'), 'samplePublisher', () => (event) => events.push(event));
  const { signAccessToken } = require('../src/common/security/jwt');
  const gateway = await listen(t, require('../src/app'));
  const gatewaySender = (url, init) => {
    assert.equal(url.origin, 'http://nginx');
    assert.equal(init.redirect, 'manual');
    return fetch(gateway + url.pathname + url.search, init);
  };
  const request = { route: 'echo', method: 'POST', body: { message: 'Nexus test' } };
  const rejected = await runPlayground(request, gatewaySender);
  assert.equal(rejected.status, 401);
  const result = await runPlayground({ ...request, token: signAccessToken({}, { subject: operator }) }, gatewaySender);
  assert.equal(result.status, 200);
  assert.equal(JSON.parse(result.body).data.message, 'Nexus test');
  assert.equal(result.headers['x-nexus-gateway'], 'gateway');
  assert.match(result.requestId, /^[a-f0-9-]{36}$/);
  assert.notEqual(result.traceId, result.requestId);
  assert.deepEqual(events.filter((event) => event.requestId === result.traceId).map(({ type }) => type),
    ['request.received', 'auth.success', 'proxy.started', 'proxy.completed', 'request.completed']);
  assert.deepEqual(upstreamAuthorization, [undefined]);
  assert.ok(result.latencyMs >= 0);
  const catalog = await runPlayground({ route: 'catalog', method: 'GET', query: { limit: '5' } }, gatewaySender);
  assert.equal(catalog.status, 200);

  const redirect = await runPlayground({ route: 'catalog', method: 'GET' }, async () => new Response('x'.repeat(20_000), {
    status: 302, headers: { 'set-cookie': 'private', location: 'https://outside.example', 'x-cache-key': 'private' }
  }));
  assert.equal(redirect.status, 302);
  assert.equal(redirect.truncated, true);
  assert.equal(redirect.body.length, 16_384);
  assert.deepEqual(redirect.headers, { 'content-type': 'text/plain;charset=UTF-8' });
});

function runner(onStart) {
  return (command, args, options) => {
    assert.equal(command, 'k6');
    assert.equal(options.shell, false);
    assert.ok(args.includes('BASE_URL=http://nginx'));
    assert.ok(args.includes('TARGET_PATH=/api/v1/catalog'));
    assert.match(args.at(-1), /10-users\.mjs$/);
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.close = (code) => { child.stdout.end(); child.emit('close', code); };
    child.kill = (signal) => { child.signal = signal; setImmediate(() => child.close(null)); };
    child.report = () => fs.writeFileSync(args.find((arg) => arg.startsWith('NEXUS_SUMMARY=')).slice(14), JSON.stringify(summary));
    onStart(child);
    return child;
  };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test('a job exceeding its deadline stops and persists a failure', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { createJobs } = require('../src/modules/traffic-lab/jobs');
  let child;
  const jobs = createJobs(directory(t), runner((processHandle) => { child = processHandle; }));
  const job = jobs.enqueue(operator, config);
  await tick();
  t.mock.timers.tick(25_000);
  await tick();
  assert.equal(child.signal, 'SIGINT');
  assert.equal(jobs.get(operator, job.id).state, 'failed');
  assert.equal(jobs.get(operator, job.id).message, 'Test exceeded its time limit');
});

test('jobs are serialized, owned, cancellable and persisted across worker restarts', async (t) => {
  const { createJobs } = require('../src/modules/traffic-lab/jobs');
  const dir = directory(t);
  const children = [];
  const jobs = createJobs(dir, runner((child) => children.push(child)));
  const first = jobs.enqueue(operator, config);
  const queued = jobs.enqueue(another, config);
  assert.equal(first.state, 'queued');
  assert.throws(() => jobs.enqueue(operator, config), { statusCode: 409 });
  assert.throws(() => jobs.cancel(another, first.id), { statusCode: 404 });
  assert.equal(jobs.cancel(another, queued.id).state, 'cancelled');
  await tick();
  assert.equal(children.length, 1);
  assert.equal(jobs.get(operator, first.id).state, 'running');
  children[0].report();
  children[0].close(0);
  assert.equal(jobs.get(operator, first.id).state, 'completed');
  assert.equal(jobs.get(operator, first.id).result.errorRate, 12.5);
  const second = jobs.enqueue(operator, config);
  await tick();
  jobs.cancel(operator, second.id);
  await tick();
  assert.equal(children[1].signal, 'SIGINT');
  assert.equal(jobs.get(operator, second.id).state, 'cancelled');
  const interruptedId = randomUUID();
  fs.writeFileSync(path.join(dir, `${interruptedId}.json`), JSON.stringify({ ...first, id: interruptedId, owner: operator, state: 'running' }));
  const restored = createJobs(dir);
  assert.equal(restored.get(operator, first.id).result.latency.p99, 15);
  assert.equal(restored.get(operator, interruptedId).state, 'failed');
});

test('worker enforces its private key and the gateway enforces DB-backed admin access', async (t) => {
  const { createJobs } = require('../src/modules/traffic-lab/jobs');
  const { createWorker } = require('../src/modules/traffic-lab/worker');
  const { registerTrafficLabRoutes } = require('../src/modules/traffic-lab/routes');
  const { signAccessToken } = require('../src/common/security/jwt');
  const { authenticateMonitoringToken, requireRole } = require('../src/modules/auth/middlewares/auth.middleware');
  const express = require('express');
  const User = require('../src/modules/auth/models/user.model');
  t.mock.method(User, 'findById', async (id) => ({ _id: id, role: id === operator ? 'admin' : 'user', isActive: true }));
  const jobStore = createJobs(directory(t), runner((child) => setImmediate(() => child.close(1))));
  const worker = await listen(t, createWorker(jobStore));
  assert.equal((await fetch(worker + '/jobs')).status, 403);
  const app = express();
  app.use(express.json(), authenticateMonitoringToken, requireRole('admin'));
  registerTrafficLabRoutes(app, (url, init) => {
    assert.match(url, /^http:\/\/traffic-lab:3200\//);
    return fetch(worker + new URL(url).pathname, init);
  });
  app.use((error, req, res, next) => res.status(error.statusCode || 500).json({ message: error.message }));
  const base = await listen(t, app) + '/traffic-lab';
  const admin = signAccessToken({}, { subject: operator });
  const user = signAccessToken({ role: 'admin' }, { subject: another });
  const call = (route, token, body) => fetch(base + route, { method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'X-Nexus-Operator': another }, body: body && JSON.stringify(body) });
  assert.equal((await call('/config', user)).status, 403);
  assert.equal((await call('/jobs', user, config)).status, 403);
  assert.equal((await call('/jobs?unknown=1', admin)).status, 400);
  assert.equal((await call('/jobs', admin, { ...config, route: 'https://example.com' })).status, 400);
  const accepted = await call('/jobs', admin, config);
  assert.equal(accepted.status, 202);
  const { data } = await accepted.json();
  assert.equal(data.state, 'queued');
  assert.equal(jobStore.get(operator, data.id).owner, undefined);
  assert.deepEqual(jobStore.list(another), []);
  await jobStore.stop();
});

test('live analysis uses measured data and preserves missing samples', () => {
  const { createProgress, readSummary } = require('../src/modules/traffic-lab/results');
  const { historicalReports } = require('../src/modules/traffic-lab/jobs');
  const start = Date.now();
  const progress = createProgress(start);
  assert.equal(progress.read(start).cache, null);
  const point = (metric, value, tags) => progress.ingest(JSON.stringify({ type: 'Point', metric, data: { value, tags, time: new Date(start).toISOString() } }));
  point('vus', 6);
  for (const value of [2, 6, 10]) { point('http_reqs', 1); point('http_req_duration', value); }
  point('nexus_outcome', 1, { outcome: 'success', gateway: 'gateway', cache: 'hit' });
  point('nexus_outcome', 1, { outcome: 'success', gateway: 'api2', cache: 'miss' });
  point('nexus_outcome', 1, { outcome: 'blocked', gateway: 'api2' });
  const current = progress.read(start + 1000);
  assert.equal(current.vus, 6);
  assert.equal(current.rps, 3);
  assert.deepEqual(current.instances, { gateway: 1, api1: 0, api2: 2, unobserved: 0 });
  assert.equal(current.cache.hitRatio, 50);
  assert.equal(current.blocked, 1);
  assert.equal(current.errorRate, 0);
  assert.deepEqual(current.latency, { p50: 6, p95: 10, p99: 10 });
  assert.equal(readSummary({}).errorRate, null);
  assert.ok(historicalReports().some(({ result }) => result.errorRate !== null));
});

test('the shared k6 script applies ramp and rate limits and records HTTP 429 separately', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../performance/k6/common.mjs'), 'utf8').replace(/^import .+$/gm, '');
  const fixture = `
    const __ENV = { NEXUS_LAB: 'true', NEXUS_VUS: '10', DURATION: '10s', NEXUS_RAMP: '2s',
      NEXUS_MAX_RPS: '25', PAUSE_SECONDS: '0.05', BASE_URL: 'http://nginx', TARGET_PATH: '/api/v1/catalog',
      LOAD_TEST_ID: 'test', NEXUS_SUMMARY: 'test-summary.json' };
    const __VU = 2;
    export const requests = [], pauses = [], counters = [];
    const sleep = (pause) => pauses.push(pause);
    class Counter {
      constructor(name) { this.name = name; }
      add(value, tags) { counters.push({ name: this.name, value, tags }); }
    }
    const http = { expectedStatuses() {}, setResponseCallback() {}, get(url, params) {
      requests.push({ url, params });
      return { status: 429, error_code: 1429, headers: { 'X-Nexus-Gateway': 'api2' } };
    } };
  `;
  const script = await import('data:text/javascript;base64,' + Buffer.from(fixture + source).toString('base64'));
  const options = script.createOptions(10);
  assert.equal(options.rps, 25);
  assert.deepEqual(options.scenarios.nexus.stages, [{ duration: '2s', target: 10 }, { duration: '8s', target: 10 }]);
  script.default();
  const [request] = script.requests;
  assert.equal(request.url, 'http://nginx/api/v1/catalog');
  assert.equal(request.params.redirects, 0);
  assert.equal(request.params.headers['X-Load-Test-ID'], 'nexus-lab-test-2');
  assert.deepEqual(script.pauses, [0.05]);
  assert.ok(script.counters.some(({ name }) => name === 'blocked_requests'));
  assert.deepEqual(script.counters.find(({ name }) => name === 'nexus_outcome').tags,
    { outcome: 'blocked', gateway: 'api2', cache: 'unobserved' });
});
