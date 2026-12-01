const mongoose = require('mongoose');
const { getRedisClient } = require('../../../config/redis');
const { commandOptions } = require('redis');
const { getUsersPerformance, getLogsPerformance } = require('../../optimization/services/mongo-optimization.service');
const { cached } = require('../utilities/cache');

async function inspectRedis(client) {
  if (!client.isReady) return { available: false };
  const signal = AbortSignal.timeout(1100);
  const options = commandOptions({ signal });
  const keys = new Set();
  let cursor = 0;
  for (let page = 0; page < 2 && keys.size < 20; page++) {
    if (!client.isReady || signal.aborted) return { available: false };
    const result = await client.scan(options, cursor, { MATCH: 'data:gateway:cache:*', COUNT: 100 });
    cursor = result.cursor;
    for (const key of result.keys) {
      keys.add(key);
      if (keys.size === 20) break;
    }
    if (!cursor) break;
  }
  if (!client.isReady || signal.aborted) return { available: false };
  const ttls = await Promise.all([...keys].map((key) => client.ttl(options, key)));
  const expiry = ttls.filter((ttl) => ttl >= 0);
  return { available: true, sampled: ttls.length, expiring: expiry.length,
    persistent: ttls.filter((ttl) => ttl === -1).length, expired: ttls.filter((ttl) => ttl === -2).length,
    min: expiry.length ? Math.min(...expiry) : null, max: expiry.length ? Math.max(...expiry) : null };
}

let inspection;
const redisTtl = cached(async () => {
  if (inspection) return { available: false };
  inspection = Promise.resolve().then(() => inspectRedis(getRedisClient()))
    .catch(() => ({ available: false })).finally(() => { inspection = undefined; });
  let timer;
  try {
    return await Promise.race([inspection, new Promise((resolve) => {
      timer = setTimeout(() => resolve({ available: false }), 1500);
    })]);
  } finally {
    clearTimeout(timer);
  }
}, 30000);

const database = cached(async () => {
  if (mongoose.connection.readyState !== 1) return { mode: null, replica: null, sharding: null };
  const command = (input) => mongoose.connection.db.admin().command(input, { timeoutMS: 1800 });
  const hello = await command({ hello: 1 }).catch(() => null);
  if (!hello) return { mode: null, replica: null, sharding: null };
  if (hello.msg === 'isdbgrid') {
    const info = await command({ listShards: 1, maxTimeMS: 1200 }).catch(() => null);
    return { mode: 'sharded', replica: null, sharding: info?.shards ? { shards: info.shards.length } : null };
  }
  if (!hello.setName) return { mode: 'standalone', replica: null, sharding: null };
  const info = await command({ replSetGetStatus: 1, maxTimeMS: 1200 }).catch(() => null);
  return { mode: 'replica', sharding: null, replica: info?.members ? {
    members: info.members.length, primary: info.members.filter((member) => member.state === 1).length,
    secondary: info.members.filter((member) => member.state === 2).length,
    healthy: info.members.filter((member) => member.health === 1).length
  } : null };
}, 15000);

const compare = cached(async (collection) => {
  const load = collection === 'users' ? getUsersPerformance : getLogsPerformance;
  const result = await load({ samePredicate: true });
  return { collection, filter: result.indexedQuery.filter, planner: result.indexedQuery.summary,
    scan: result.unindexedQuery.summary, limit: result.indexedQuery.limit };
}, 15000);

module.exports = { redisTtl, database, compare, inspectRedis };
