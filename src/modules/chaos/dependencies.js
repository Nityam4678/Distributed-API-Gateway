const net = require('node:net');
const { enabled, mongo, scope } = require('./config');
const env = require('../../config/env');
const { active, watchLease } = require('./lease');

const relays = [
  { scenario: 'redis-disconnect', target: 'redis', host: 'redis', port: 6379, localPort: 16379 },
  ...(mongo ? [{ scenario: 'mongo-disconnect', target: 'mongodb', host: 'mongodb', port: 27017, localPort: 27018 }] : [])
];
const scoped = enabled && env.instanceName === scope;

function makeRelay({ host, port, localPort }, blocked) {
  const sockets = new Set();
  const server = net.createServer((client) => {
    if (blocked() || sockets.size >= 64) { client.destroy(); return; }
    const source = net.connect(port, host);
    sockets.add(client);
    const close = () => { client.destroy(); source.destroy(); sockets.delete(client); };
    client.once('close', close);
    source.once('close', close);
    client.on('error', close);
    source.on('error', close);
    client.pipe(source).pipe(client);
  });
  const closeAll = () => sockets.forEach((socket) => socket.destroy());
  return {
    start() {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(localPort, '127.0.0.1', () => resolve(server.address().port));
      });
    },
    check() { if (blocked()) closeAll(); },
    stop() { closeAll(); server.close(); }
  };
}

async function startFaultReaders() {
  if (!enabled) return () => {};
  const readers = scoped ? relays.map((relay) => makeRelay(relay, () => active(relay.scenario, relay.target))) : [];
  try { await Promise.all(readers.map((reader) => reader.start())); }
  catch (error) { readers.forEach((reader) => reader.stop()); throw error; }
  const stop = watchLease(() => readers.forEach((reader) => reader.check()));
  return () => { stop(); readers.forEach((reader) => reader.stop()); };
}

function relayUrl(uri, port) {
  const target = new URL(uri);
  target.hostname = '127.0.0.1';
  target.port = String(port);
  return target;
}

function mongoUri() {
  if (!scoped || !mongo) return env.mongoUri;
  const target = relayUrl(env.mongoUri, 27018);
  target.searchParams.set('directConnection', 'true');
  return target.href;
}
function redisUrl() { return scoped ? relayUrl(env.redisUrl, 16379).href : env.redisUrl; }
function disconnected(target) { return scoped && Boolean(active(target === 'redis' ? 'redis-disconnect' : 'mongo-disconnect', target)); }

module.exports = { startFaultReaders, makeRelay, scoped, mongoUri, redisUrl, disconnected };
