const { sanitizeEvent, serviceFilter, batchSize, maxPayload } = require('./protocol');

const replayAgeMs = 120_000;
const replayCapacity = 512;
const relayCapacity = 512;
const clientCapacity = 128;
const clientLimit = 48;
const authenticationLimit = 16;

function matches(event, filter) {
  return filter.size === 0 || filter.has(event.service);
}

function attachRelay(io, { authorize, revalidate, redisReady, now = Date.now }) {
  const recent = new Map();
  const pending = [];
  const clients = new Set();
  const counters = { invalid: 0, duplicate: 0, relay_overflow: 0, client_overflow: 0, client_timeout: 0 };
  let authenticating = 0;
  let sequence = 0;

  function trimRecent() {
    for (const [id, row] of recent) {
      if (recent.size <= replayCapacity && row.receivedAt >= now() - replayAgeMs) break;
      recent.delete(id);
    }
  }

  function ingest(value) {
    const event = sanitizeEvent(value);
    if (!event) {
      counters.invalid++;
      return;
    }
    if (recent.has(event.eventId)) {
      counters.duplicate++;
      return;
    }
    const entry = { event, sequence: ++sequence, receivedAt: now() };
    recent.set(event.eventId, entry);
    trimRecent();
    if (pending.length >= relayCapacity) counters.relay_overflow++;
    else pending.push(entry);
  }

  function receive(payload) {
    if (typeof payload !== 'string' || Buffer.byteLength(payload) > maxPayload) {
      counters.invalid++;
      return;
    }
    try {
      const batch = JSON.parse(payload);
      if (!Array.isArray(batch) || batch.length > batchSize) {
        counters.invalid++;
        return;
      }
      batch.forEach(ingest);
    } catch {
      counters.invalid++;
    }
  }

  function pump(client) {
    const { socket, filter } = client;
    if (!socket.connected || !filter || client.busy || client.identity.expiresAt <= now()) return;
    const replay = Boolean(client.replay?.length);
    const events = replay ? client.replay : client.pending.splice(0, batchSize);
    client.replay = null;
    if (!events.length) return;
    client.busy = true;
    socket.timeout(3000).emit('telemetry:events', { replay, events }, (error) => {
      client.busy = false;
      if (error) {
        counters.client_timeout += events.length + client.pending.length;
        socket.disconnect(true);
      }
    });
  }

  function flush() {
    trimRecent();
    const batch = pending.splice(0);
    for (const client of clients) {
      if (!client.filter) continue;
      for (const { event, sequence } of batch) {
        if (sequence <= client.anchor || !matches(event, client.filter)) continue;
        if (client.pending.length === clientCapacity) {
          client.pending.shift();
          counters.client_overflow++;
        }
        client.pending.push(event);
      }
      pump(client);
    }
  }

  function status() {
    return {
      redisReady: redisReady(),
      dropped: counters.relay_overflow + counters.client_overflow + counters.client_timeout,
      invalid: counters.invalid,
      duplicate: counters.duplicate
    };
  }

  function reject(next, code) {
    const error = new Error('Telemetry connection was refused');
    error.data = { code };
    next(error);
  }

  io.use(async (socket, next) => {
    if (authenticating >= authenticationLimit || clients.size + authenticating >= clientLimit) {
      return reject(next, 'busy');
    }
    authenticating++;
    try {
      const identity = await authorize(socket.handshake.auth?.token);
      if (identity?.error) return reject(next, identity.error);
      if (!identity || identity.expiresAt <= now()) return reject(next, 'forbidden');
      socket.data.identity = identity;
      delete socket.handshake.auth.token;
      next();
    } catch {
      reject(next, 'unavailable');
    } finally {
      authenticating--;
    }
  });

  io.on('connection', (socket) => {
    const client = { socket, identity: socket.data.identity, filter: null, pending: [], subscribedAt: -Infinity, violations: 0 };
    clients.add(client);
    const expire = setTimeout(() => {
      socket.emit('telemetry:revoked');
      socket.disconnect(true);
    }, Math.max(0, Math.min(client.identity.expiresAt - now(), 2_147_483_647))).unref();

    socket.on('telemetry:subscribe', (data, acknowledge) => {
      if (typeof acknowledge !== 'function') return;
      if (now() - client.subscribedAt < 300) {
        if (++client.violations >= 8) socket.disconnect(true);
        else acknowledge({ ok: false, code: 'rate_limited' });
        return;
      }
      client.violations = 0;
      client.subscribedAt = now();
      const filter = serviceFilter(data);
      if (!filter || client.identity.expiresAt <= now()) return acknowledge({ ok: false, code: 'invalid_filter' });
      client.filter = filter;
      client.pending.length = 0;
      trimRecent();
      client.anchor = sequence;
      client.replay = [...recent.values()].map(({ event }) => event)
        .filter((event) => matches(event, filter)).slice(-batchSize);
      acknowledge({ ok: true, ...status() });
    });

    socket.on('disconnect', () => {
      clearTimeout(expire);
      clients.delete(client);
    });
  });

  const delivery = setInterval(flush, 80).unref();
  const heartbeat = setInterval(() => {
    for (const client of clients) {
      if (client.filter && client.identity.expiresAt > now()) client.socket.volatile.emit('telemetry:status', status());
    }
  }, 1500).unref();

  let checking = false;
  const permissions = setInterval(async () => {
    if (checking || !clients.size) return;
    checking = true;
    const checks = new Map();
    try {
      await Promise.all([...clients].map(async ({ identity, socket }) => {
        if (!checks.has(identity.id)) checks.set(identity.id, revalidate(identity.id).catch(() => false));
        if (!await checks.get(identity.id) && socket.connected) {
          socket.emit('telemetry:revoked');
          socket.disconnect(true);
        }
      }));
    } finally {
      checking = false;
    }
  }, 30_000).unref();

  return {
    ingest, receive, flush, status,
    close() {
      clearInterval(delivery);
      clearInterval(heartbeat);
      clearInterval(permissions);
      pending.length = 0;
      recent.clear();
      for (const { socket } of clients) socket.disconnect(true);
    }
  };
}

module.exports = { attachRelay };
