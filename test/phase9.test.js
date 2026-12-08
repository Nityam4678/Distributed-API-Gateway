const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID, createHmac } = require('node:crypto');
const { createServer } = require('node:http');
const { request } = require('./support/http.cjs');

Object.assign(process.env, { NODE_ENV: 'test', JWT_SECRET: randomBytes(32).toString('hex'),
  CORS_ORIGIN: 'https://nexus.example.test', CACHE_ENABLED: 'false', RATE_LIMIT_ENABLED: 'false', TRUST_PROXY_HOPS: '0',
  TRAFFIC_LAB_ENABLED: 'true', TRAFFIC_LAB_LOCAL_ENV: 'true', TRAFFIC_LAB_KEY: randomBytes(32).toString('hex') });
require.cache[require.resolve('../src/config/logger')] = { exports: { info() {}, warn() {}, error() {} } };

const { signAccessToken, verifyAccessToken, verifyRefreshToken } = require('../src/common/security/jwt');
const { logout, refreshTokens } = require('../src/modules/auth/services/auth.service');
const User = require('../src/modules/auth/models/user.model');
const RefreshToken = require('../src/modules/auth/models/refresh-token.model');
const Log = require('../src/modules/logging/models/log.model');
const subject = '507f1f77bcf86cd799439011';

test('JWT purposes, signing algorithm, expiration and refresh concurrency', async (t) => {
  const access = signAccessToken({ type: 'access' }, { subject });
  const refresh = signAccessToken({ type: 'refresh' }, { subject, jwtid: '507f1f77bcf86cd799439012' });
  const wrongAlgorithm = require('jsonwebtoken').sign({ sub: subject }, process.env.JWT_SECRET, { algorithm: 'HS384', expiresIn: '10m' });
  assert.equal(verifyAccessToken(access).sub, subject);
  assert.throws(() => verifyAccessToken(wrongAlgorithm));
  assert.throws(() => verifyAccessToken(refresh));
  assert.throws(() => verifyRefreshToken(access));
  assert.throws(() => verifyAccessToken(signAccessToken({}, { subject, expiresIn: -1 })));
  const [header, claims, signature] = refresh.split('.');
  const invalid = `${header}.${claims}.${signature[0] === 'a' ? 'b' : 'a'}${signature.slice(1)}`;
  await assert.rejects(logout(invalid), { statusCode: 401 });
  await assert.rejects(refreshTokens(invalid), { statusCode: 401 });

  t.mock.method(User, 'findById', async () => ({ _id: subject, isActive: true, toSafeJSON: () => ({ id: subject }) }));
  let revoked = false;
  t.mock.method(RefreshToken, 'findOneAndUpdate', async (filter) => {
    assert.equal(filter.user, subject);
    assert.equal(filter.revokedAt, null);
    if (revoked) return null;
    revoked = true;
    return { _id: 'stored' };
  });
  t.mock.method(RefreshToken, 'create', async () => {});
  t.mock.method(RefreshToken, 'updateOne', async () => {});
  const results = await Promise.allSettled([refreshTokens(refresh), refreshTokens(refresh)]);
  assert.equal(results.filter(({ status }) => status === 'fulfilled').length, 1);
  assert.equal(results.find(({ status }) => status === 'rejected').reason.statusCode, 401);
});

test('gateway keeps request correlation, restricts CORS and redacts persisted request URLs', async (t) => {
  const rows = [];
  t.mock.method(Log, 'create', async (row) => rows.push(row));
  const http = createServer(require('../src/app'));
  const allowed = await request(http, '/health', { headers: { Origin: 'https://nexus.example.test', 'X-Request-ID': 'valid.req-42' } });
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://nexus.example.test');
  assert.equal(allowed.headers.get('x-request-id'), 'valid.req-42');

  const unreadable = await request(http, '/api/v1/users/private-user?access_token=private-token', {
    headers: { Origin: 'https://untrusted.example.test', 'X-Request-ID': 'x'.repeat(100) }
  });
  assert.equal(unreadable.status, 401);
  assert.equal(unreadable.headers.get('access-control-allow-origin'), null);
  assert.match(unreadable.headers.get('x-request-id'), /^[a-f0-9-]{36}$/);
  assert.ok(rows.some(({ route }) => route === '/api/v1/users'));
  assert.doesNotMatch(JSON.stringify(rows), /private-user|private-token/);

  const refresh = signAccessToken({ type: 'refresh' }, { subject, jwtid: '507f1f77bcf86cd799439012' });
  const rejected = await request(http, '/api/v1/users', { headers: { Authorization: `Bearer ${refresh}` } });
  assert.equal(rejected.status, 401);
  const malformedLogFilter = await request(http, '/logs?url[x]=nested', { headers: { Authorization: 'Bearer bad' } });
  assert.equal(malformedLogFilter.status, 401);
});

test('local load-test identities require the worker proof and cache keys keep sensitive input opaque', () => {
  const { labIdentity } = require('../src/modules/traffic-lab/identity');
  const { buildCacheKey, buildCachePrefix } = require('../src/gateway/cache/cache-key.service');
  const header = { 'x-load-test-id': 'lab-operator-1' };
  const req = { method: 'GET', get: (name) => header[name] };
  assert.equal(labIdentity(req, 'catalog'), null);
  header['x-nexus-lab-proof'] = createHmac('sha256', process.env.TRAFFIC_LAB_KEY).update('nexus-rate-limit:lab-operator-1').digest('hex');
  assert.equal(labIdentity(req, 'catalog'), 'lab-operator-1');
  assert.equal(labIdentity(req, 'users'), null);
  const scope = { serviceName: 'catalog', method: 'GET', userId: 'private-user', basePath: '/api/v1/catalog' };
  const key = buildCacheKey({ ...scope, originalUrl: '/api/v1/catalog?key=private-value' });
  assert.ok(key.startsWith(buildCachePrefix(scope)));
  assert.doesNotMatch(key, /private-user|private-value/);
});

test('live Redis Pub/Sub delivers a bounded sanitized event through the relay', { skip: !process.env.NEXUS_TEST_REDIS_URL, timeout: 5000 }, async (t) => {
  const { createClient } = require('redis');
  const { makePublisher } = require('../src/modules/telemetry/publisher');
  const { attachRelay } = require('../src/modules/telemetry/relay');
  const { channel } = require('../src/modules/telemetry/protocol');
  const sender = createClient({ url: process.env.NEXUS_TEST_REDIS_URL });
  const receiver = sender.duplicate();
  sender.on('error', () => {});
  receiver.on('error', () => {});
  const relay = attachRelay({ use() {}, on() {} }, { redisReady: () => receiver.isReady });
  t.after(async () => {
    relay.close();
    await Promise.allSettled([sender, receiver].filter(({ isOpen }) => isOpen).map((client) => client.disconnect()));
  });
  await Promise.all([sender.connect(), receiver.connect()]);
  let arrived;
  const received = new Promise((resolve) => { arrived = resolve; });
  await receiver.subscribe(channel, (payload) => { relay.receive(payload); arrived(); });
  const publisher = makePublisher(sender);
  t.after(() => publisher.close());
  const event = { version: 1, eventId: randomUUID(), timestamp: Date.now(), type: 'service.status_changed',
    destinationNode: 'catalog', previousStatus: 'offline', status: 'healthy' };
  publisher.enqueue(event);
  publisher.enqueue(event);
  await publisher.flush();
  const deadline = AbortSignal.timeout(3000);
  await Promise.race([received, new Promise((_, reject) => deadline.addEventListener('abort', () => reject(deadline.reason), { once: true }))]);
  assert.equal(relay.status().duplicate, 1);
});
