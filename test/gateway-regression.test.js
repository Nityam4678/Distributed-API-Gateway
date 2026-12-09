const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');

Object.assign(process.env, {
  NODE_ENV: 'production', JWT_SECRET: randomBytes(32).toString('hex'),
  RATE_LIMIT_ENABLED: 'false', CACHE_ENABLED: 'true', GATEWAY_RESPONSE_FORMAT: 'true',
  CACHE_INVALIDATION_ENABLED: 'true', NEXUS_CHAOS_LOCAL: 'false', TELEMETRY_ENABLED: 'false'
});

async function listen(t, server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  return 'http://127.0.0.1:' + server.address().port;
}

test('gateway proxy and cache HTTP contracts', async (t) => {
  let version = 1;
  const upstream = createServer((req, res) => {
    if (req.method === 'DELETE') {
      version++;
      return res.writeHead(204).end();
    }
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/gone') res.statusCode = 404;
    res.end(JSON.stringify({ version }));
  });
  process.env.CATALOG_SERVICE_URL = await listen(t, upstream);
  t.mock.method(require('../src/modules/logging/models/log.model'), 'create', async () => {});
  const redis = require('../src/config/redis');
  // Only persistence is substituted. Exercise both HTTP servers and the real Redis key and value codecs.
  const values = new Map();
  const client = {
    isOpen: true, isReady: true,
    async hGetAll(key) { return values.get(key) || {}; },
    async ttl(key) { return values.has(key) ? 37 : -2; },
    async *scanIterator({ MATCH }) { for (const key of values.keys()) if (key.startsWith(MATCH.slice(0, -1))) yield key; },
    async del(key) { values.delete(key); },
    multi() {
      const results = [];
      return {
        hGetAll(key) { results.push(client.hGetAll(key)); return this; },
        ttl(key) { results.push(client.ttl(key)); return this; },
        hSet(key, fields) { values.set(key, fields); return this; },
        expire() { return this; },
        exec() { return Promise.all(results); }
      };
    }
  };
  t.mock.method(redis, 'getRedisClient', () => client);
  const server = createServer(require('../src/app'));
  const url = await listen(t, server) + '/api/v1/catalog';
  await t.test('cache hits preserve the envelope and use the current request ID and Redis TTL', async () => {
    const cold = await fetch(url);
    const warm = await fetch(url);
    assert.equal(cold.headers.get('x-cache'), 'MISS');
    assert.equal(warm.headers.get('x-cache'), 'HIT');
    const body = await cold.json();
    assert.deepEqual(await warm.json(), { ...body, requestId: warm.headers.get('x-request-id') });
    assert.equal(warm.headers.get('x-cache-ttl-remaining'), '37');
    assert.equal(warm.headers.get('x-gateway-service'), 'catalog');
  });
  await t.test('a successful empty mutation invalidates cached GETs', async () => {
    assert.equal((await fetch(url, { method: 'DELETE' })).status, 204);
    const fresh = await fetch(url);
    assert.equal(fresh.headers.get('x-cache'), 'MISS');
    assert.equal((await fresh.json()).data.version, 2);
  });
  await t.test('the upstream status agrees with the response envelope', async () => {
    const missing = await fetch(url + '/gone');
    assert.equal(missing.status, 404);
    assert.equal((await missing.json()).success, false);
  });
  await t.test('HTTP proxies never subscribe to unscoped WebSocket upgrades', () => {
    assert.equal(server.listenerCount('upgrade'), 0);
  });
  await t.test('transport failures return safe correlated JSON', async () => {
    upstream.closeAllConnections();
    await new Promise((resolve) => upstream.close(resolve));
    const failed = await fetch(url + '/missing?secret=private-value');
    assert.equal(failed.status, 504);
    const text = await failed.text();
    assert.doesNotMatch(text, /private-value/);
    assert.equal(JSON.parse(text).requestId, failed.headers.get('x-request-id'));
  });
});
