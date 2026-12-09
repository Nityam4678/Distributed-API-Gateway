const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes, randomUUID } = require('node:crypto');

Object.assign(process.env, {
  NODE_ENV: 'production', INSTANCE_NAME: 'api1', NEXUS_CHAOS_LOCAL: 'true',
  NEXUS_CHAOS_MONGO: 'true', NEXUS_CHAOS_KEY: randomBytes(32).toString('hex'),
  MONGO_URI: 'mongodb://app:example%40pass@mongodb:27017/nexus?authSource=nexus',
  REDIS_URL: 'redis://:example%40pass@redis:6379/2'
});

test('chaos relay changes only the endpoint and Mongo direct connection mode', () => {
  const { mongoUri, redisUrl } = require('../src/modules/chaos/dependencies');
  const mongo = new URL(mongoUri());
  const redis = new URL(redisUrl());
  assert.equal(mongo.host, '127.0.0.1:27018');
  assert.equal(mongo.searchParams.get('directConnection'), 'true');
  assert.equal(mongo.searchParams.get('authSource'), 'nexus');
  assert.equal(mongo.pathname, '/nexus');
  assert.equal(mongo.username, 'app');
  assert.equal(redis.host, '127.0.0.1:16379');
  assert.equal(redis.pathname, '/2');
  for (const endpoint of [redis, mongo]) assert.equal(endpoint.password, 'example%40pass');
});

test('invalid ports, partial numeric quotas and fractional TTLs fail at startup', () => {
  for (const [key, value] of [['PORT', '65536'], ['RATE_LIMIT_LIMIT', '12oops'], ['CACHE_TTL_SECONDS', '0.5']]) {
    assert.throws(() => execFileSync(process.execPath, ['-e', "require('./src/config/env')"], {
      env: { ...process.env, [key]: value }, stdio: 'pipe'
    }), /must be/);
  }
});

test('quota durations keep millisecond precision and round only HTTP retry seconds', async () => {
  for (const algorithm of ['fixed-window', 'sliding-window']) {
    const Strategy = require('../src/gateway/rate-limit/strategies/' + algorithm + '.strategy');
    const strategy = new Strategy({ async eval(script, options) {
      assert.equal(options.arguments[1], '1250');
      assert.match(script, /PEXPIRE/);
      return [4, 1250];
    } });
    const result = await strategy.evaluate({ key: 'test', limit: 3, windowMs: 1250, now: 1000 });
    assert.equal(result.allowed, false);
    assert.equal(result.resetAfterMs, 1250);
    assert.equal(result.retryAfter, 2);
  }
});

test('live Redis bounds sliding-window history without losing the attempted-request policy',
  { skip: !process.env.NEXUS_TEST_REDIS_URL, timeout: 6000 }, async (t) => {
    const Sliding = require('../src/gateway/rate-limit/strategies/sliding-window.strategy');
    const client = require('redis').createClient({ url: process.env.NEXUS_TEST_REDIS_URL, socket: { reconnectStrategy: false } });
    const key = 'nexus:test:' + randomUUID();
    client.on('error', () => {});
    t.after(async () => {
      try { if (client.isReady) await client.del(key); }
      finally { if (client.isOpen) await client.disconnect(); }
    });
    await client.connect();
    const limiter = new Sliding(client);
    const call = now => limiter.evaluate({ key, now, limit: 2, windowMs: 5000 });
    assert.ok((await call(0)).allowed);
    assert.ok((await call(1000)).allowed);
    assert.equal((await call(2000)).resetAfterMs, 4000);
    assert.equal((await call(5000)).allowed, false);
    assert.equal(await client.zCard(key), 2);
    assert.ok((await call(7000)).allowed);
  });
