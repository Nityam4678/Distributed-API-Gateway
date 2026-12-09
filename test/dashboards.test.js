const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const { createRequire } = require('node:module');
const { randomBytes, randomUUID } = require('node:crypto');
const test = require('node:test');

Object.assign(process.env, { NODE_ENV: 'test', INSTANCE_NAME: 'gateway', JWT_SECRET: randomBytes(32).toString('hex'), API_PREFIX: '/api/v1' });
const loggerPath = require.resolve('../src/config/logger');
require.cache[loggerPath] = { exports: { info() {}, error() {}, warn() {} } };

const mongoose = require('mongoose');
const User = require('../src/modules/auth/models/user.model');
const Log = require('../src/modules/logging/models/log.model');
const { signAccessToken } = require('../src/common/security/jwt');
const { inspectRedis, database } = require('../src/modules/observability/services/inspection');
const { getLogsPerformance, summarizeExplain } = require('../src/modules/optimization/services/mongo-optimization.service');
const { summary, trend } = require('../src/modules/observability/utilities/queries');

test('dashboard APIs enforce monitoring access, validate filters, redact records and load stored traces', async (t) => {
  mongoose.connection.readyState = 1;
  t.after(() => { mongoose.connection.readyState = 0; });
  const adminId = '507f1f77bcf86cd799439011';
  const rowId = '507f1f77bcf86cd799439013';
  const traceId = randomUUID();
  const httpId = randomUUID();
  const jwt = signAccessToken({}, { subject: adminId });
  const userToken = signAccessToken({ role: 'admin' }, { subject: '507f1f77bcf86cd799439012' });
  t.mock.method(User, 'findById', async (id) => ({ _id: id, isActive: true, role: id === adminId ? 'admin' : 'user' }));
  t.mock.method(Log, 'create', async () => {});
  const row = { _id: rowId, traceId, requestId: httpId, timestamp: new Date(), type: 'request', level: 'http',
    url: '/api/v1/catalog/item?secret=private', service: 'payments', cacheHit: false, status: 200,
    method: 'GET', instance: 'gateway', latencyMs: 24, observedRoute: null, ip: '192.0.2.99' };
  let criteria, sorting, skip, limit;
  t.mock.method(Log, 'find', (query) => {
    criteria = query;
    return {
      select() { return this; }, sort(value) { sorting = value; return this; },
      skip(value) { skip = value; return this; }, limit(value) { limit = value; return this; },
      maxTimeMS(maximum) { assert.equal(maximum, 1800); return this; }, async lean() { return [row]; }
    };
  });
  t.mock.method(Log, 'countDocuments', () => ({ async maxTimeMS() { return 170; } }));
  const first = {
    version: 1, eventId: randomUUID(), timestamp: Date.now(), requestId: traceId, sequence: 1, gatewayInstance: 'gateway',
    type: 'request.received', service: 'catalog', method: 'GET', route: '/api/v1/catalog', stage: 'gateway',
    sourceNode: null, destinationNode: 'gateway', durationMs: 0, statusCode: null
  };
  t.mock.method(Log, 'findById', (id) => ({
    select() { return this; }, maxTimeMS() { return this; },
    async lean() {
      return id === rowId ? { traceId, trace: [
        { ...first, eventId: randomUUID(), sequence: 2, type: 'cache.hit', stage: 'cache',
          sourceNode: 'redis', durationMs: 12, stageStartedMs: 2, authorization: 'private' },
        first, { ...first, requestId: randomUUID() }
      ] } : null;
    }
  }));
  const app = http.createServer(require('../src/app'));
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  t.after(() => { app.closeAllConnections(); app.close(); });
  const base = 'http://127.0.0.1:' + app.address().port + '/api/v1/observability';
  const read = (route, token = jwt) => fetch(base + route, { headers: token ? { Authorization: 'Bearer ' + token } : {} });

  for (const route of ['/requests', '/logs', '/database', '/database/compare', '/cache/ttl', '/requests/' + rowId + '/trace']) {
    assert.equal((await read(route, null)).status, 401);
    assert.equal((await read(route, userToken)).status, 403);
  }
  for (const route of ['/requests?page=101', '/requests?sort=__proto__', '/logs?status[$ne]=200',
    '/logs?requestId=secret:private', '/database/compare?collection=secrets', '/requests/nope/trace']) {
    assert.equal((await read(route)).status, 400);
  }
  const originalDb = mongoose.connection.db;
  let inspections = 0;
  try {
    mongoose.connection.db = { admin: () => ({ async command() { inspections++; return {}; } }) };
    for (const path of ['/database', '/database', '/cache/ttl', '/cache/ttl']) {
      assert.equal((await read(path)).status, 200);
    }
    assert.equal(inspections, 1, 'the dashboard must reuse its snapshot across HTTP requests');
  } finally {
    mongoose.connection.db = originalDb;
  }
  const response = await read('/requests?page=2&limit=10&sort=duration&order=asc&service=catalog&status=2xx&q=' + encodeURIComponent('a.*(b)'));
  const { data } = await response.json();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(sorting, { latencyMs: 1, _id: 1 });
  assert.equal(skip, 10);
  assert.equal(limit, 10);
  assert.equal(data.pages, 17);
  assert.equal(criteria.type, 'request');
  assert.deepEqual(criteria.status, { $gte: 200, $lt: 300 });
  assert.ok(criteria.$and.at(-1).$or[0].observedRoute.test('a.*(b)'));
  assert.equal(criteria.$and.at(-1).$or[0].observedRoute.test('axxb'), false);
  assert.equal(data.items[0].service, 'catalog');
  assert.equal(data.items[0].cacheStatus, null);
  assert.equal(data.items[0].requestId, httpId);
  assert.doesNotMatch(JSON.stringify(data), /private|192\.0\.2/);

  await read('/logs?requestId=' + traceId + '&level=http');
  assert.equal(criteria.level, 'http');
  assert.deepEqual(criteria.$and[0].$or, [{ traceId }, { requestId: traceId }]);
  const saved = (await (await read('/requests/' + rowId + '/trace')).json()).data;
  assert.deepEqual(saved.events.map(({ sequence }) => sequence), [1, 2]);
  assert.equal(saved.events[1].stageStartedMs, 2);
  assert.doesNotMatch(JSON.stringify(saved), /authorization|private/);
  assert.equal((await read('/requests/' + adminId + '/trace')).status, 404);
});

test('Redis TTL inspection limits SCAN pages and TTL calls, omits keys, and handles missing samples', async () => {
  let scans = 0;
  let lookups = 0;
  const client = { isReady: true, async scan(options, cursor, filters) {
    assert.ok(options.signal instanceof AbortSignal);
    assert.equal(filters.MATCH, 'data:gateway:cache:*');
    scans++;
    return { cursor: cursor + 1, keys: Array.from({ length: scans === 1 ? 12 : 80 }, (_, i) => 'private-' + scans + '-' + i) };
  }, async ttl() {
    lookups++;
    return lookups === 1 ? -2 : lookups === 2 ? -1 : lookups;
  } };
  const sample = await inspectRedis(client);
  assert.equal(scans, 2);
  assert.equal(lookups, 20);
  assert.deepEqual(sample, { available: true, sampled: 20, expiring: 18, persistent: 1, expired: 1, min: 3, max: 20 });
  assert.doesNotMatch(JSON.stringify(sample), /private/);
  assert.deepEqual(await inspectRedis({ isReady: false }), { available: false });
  const empty = await inspectRedis({ isReady: true, async scan() { return { cursor: 0, keys: [] }; } });
  assert.equal(empty.sampled, 0);
  assert.equal(empty.min, null);
});

test('new metrics are based on instrumented counters and histogram queries', () => {
  const queries = summary('6h');
  assert.match(queries.cacheHits, /increase\(gateway_cache_requests_total.*result="hit".*\[6h\]/);
  assert.match(queries.cacheMisses, /result="miss"/);
  assert.match(queries.allowedCount, /gateway_rate_limit_allowed_total/);
  assert.match(queries.blockedReasons, /sum by \(reason\)/);
  assert.match(queries.instanceError, /sum by \(instance,gateway_node\)/);
  assert.match(trend.success, /status_code=~"2\.\.".*> 0/);
  assert.match(trend.p50, /histogram_quantile\(0.5/);
  assert.match(trend.p99, /histogram_quantile\(0.99/);
});

test('Mongo comparison uses the same predicate and reports an unavailable scan independently', async (t) => {
  mongoose.connection.readyState = 1;
  t.after(() => { mongoose.connection.readyState = 0; });
  let filters;
  const explain = { queryPlanner: { winningPlan: { queryPlan: { stage: 'LIMIT', inputStage: {
    stage: 'FETCH', inputStage: { stage: 'IXSCAN', indexName: 'service_status_timestamp' }
  } } } }, executionStats: { executionTimeMillis: 2, nReturned: 4, totalDocsExamined: 4, totalKeysExamined: 4 } };
  t.mock.method(Log, 'find', (filter) => {
    filters = filter;
    return {
      sort() { return this; }, limit() { return this; }, maxTimeMS() { return this; },
      async explain() { return explain; },
      clone() { return { hint(hint) { assert.deepEqual(hint, { $natural: 1 }); return this; }, maxTimeMS() { return this; },
        async explain() { throw new Error('fixture timeout'); } }; }
    };
  });
  const data = await getLogsPerformance({ samePredicate: true });
  assert.deepEqual(data.indexedQuery.filter, filters);
  assert.deepEqual(data.unindexedQuery.filter, filters);
  assert.equal(data.indexedQuery.summary.indexName, 'service_status_timestamp');
  assert.equal(data.unindexedQuery.summary, null);
  assert.equal(summarizeExplain(null), null);
});

test('Mongo modes come from server readings and omit internal topology addresses', async () => {
  mongoose.connection.readyState = 1;
  const original = mongoose.connection.db;
  let mode;
  mongoose.connection.db = { admin: () => ({ async command(body) {
    if (body.hello) return mode;
    if (body.replSetGetStatus) return { members: [{ state: 1, health: 1 }, { state: 2, health: 1 }, { state: 2, health: 0 }] };
    return { shards: [{ host: 'private.internal:27017' }, { host: 'internal.two:27017' }] };
  } }) };
  try {
    mode = { setName: 'rs0' };
    assert.deepEqual((await database('testReplica')).replica, { members: 3, primary: 1, secondary: 2, healthy: 2 });
    mode = { msg: 'isdbgrid' };
    const sharded = await database('testSharded');
    assert.equal(sharded.sharding.shards, 2);
    assert.doesNotMatch(JSON.stringify(sharded), /internal/);
  } finally {
    mongoose.connection.db = original;
    mongoose.connection.readyState = 0;
  }
});

test('CSV, observed spans, and limiter simulations preserve data semantics', () => {
  const resolveFrontend = createRequire(require.resolve('../frontend/package.json'));
  const { buildSync } = resolveFrontend('esbuild');
  function frontend(file) {
    const { outputFiles } = buildSync({ entryPoints: [file], bundle: true, platform: 'node', packages: 'external',
      format: 'cjs', write: false, logLevel: 'silent', jsx: 'automatic' });
    const module = { exports: {} };
    new Function('module', 'exports', 'require', outputFiles[0].text)(module, module.exports, resolveFrontend);
    return module.exports;
  }
  const { traceRows } = frontend('frontend/src/components/traceWaterfall.tsx');
  const { limiterState } = frontend('frontend/src/components/limiterSimulation.tsx');
  const rows = traceRows([{ type: 'auth.success', stage: 'auth', durationMs: 6, stageStartedMs: 2 },
    { type: 'proxy.started', stage: 'proxy', durationMs: 11 }]);
  assert.equal(rows[1].duration, 4);
  assert.equal(rows[3].event, undefined);
  assert.equal(rows[4].duration, null);
  assert.equal(rows[4].end, 11);
  assert.equal(limiterState('fixed-window', 6, [{ second: 2, allowed: true }]), 2);
  assert.equal(limiterState('sliding-window', 4, [{ second: 1, allowed: false }]), 2);
  assert.equal(limiterState('token-bucket', 2, [{ second: 1, allowed: true }]), 2.6);
  const { csvCell } = frontend('frontend/src/pages/Explorer.tsx');
  assert.equal(csvCell('=1+1'), '"\'=1+1"');
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
});
