const { Counter } = require('prom-client');
const env = require('../../config/env');
const { channel, batchSize } = require('./protocol');

const dropped = new Counter({
  name: 'gateway_telemetry_dropped_events_total',
  help: 'Gateway telemetry events discarded before delivery to the relay',
  labelNames: ['instance', 'reason']
});
const sampledOut = new Counter({
  name: 'gateway_telemetry_sampled_out_requests_total',
  help: 'Requests excluded by the telemetry sampling policy',
  labelNames: ['instance']
});
const configRate = Number(process.env.TELEMETRY_SAMPLE_RATE || 1);
const sampleRate = Number.isFinite(configRate) ? Math.min(1, Math.max(0, configRate)) : 1;

function makePublisher(client, { capacity = 2048, count = () => {} } = {}) {
  const queue = [];
  let active = true;
  let busy = false;

  async function flush() {
    if (!active || busy || !queue.length) return;
    if (!client.isReady) {
      count('redis_unavailable', queue.length);
      queue.length = 0;
      return;
    }
    busy = true;
    const batch = queue.splice(0, batchSize);
    // Drop an indeterminate batch on timeout. Never retry a Pub/Sub write.
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      if (client.isOpen) void client.disconnect().catch(() => {});
    }, 1500).unref();
    try {
      const subscribers = await client.publish(channel, JSON.stringify(batch));
      if (!subscribers) count('no_subscribers', batch.length);
    } catch {
      count(timedOut ? 'publish_timeout' : 'publish_failed', batch.length);
    } finally {
      clearTimeout(timer);
      busy = false;
    }
  }

  return {
    enqueue(event) {
      if (!active) return;
      if (!client.isReady) count('redis_unavailable', 1);
      else if (queue.length >= capacity) count('queue_full', 1);
      else queue.push(event);
    },
    flush,
    close() {
      active = false;
      if (queue.length) count('shutdown', queue.length);
      queue.length = 0;
    }
  };
}

let publisher;
let shutdown;
function startPublisher() {
  if (publisher || process.env.TELEMETRY_ENABLED !== 'true') return;
  try {
    const client = require('./redis').createTelemetryConnection();
    const count = (reason, value) => dropped.inc({ instance: env.instanceName, reason }, value);
    const instance = makePublisher(client, { count });
    publisher = instance;
    let connecting = false;
    function connect() {
      if (connecting || client.isOpen) return;
      connecting = true;
      void client.connect().catch(() => {}).finally(() => { connecting = false; });
    }
    const timer = setInterval(() => {
      connect();
      void instance.flush();
    }, 40).unref();
    connect();
    shutdown = async () => {
      clearInterval(timer);
      instance.close();
      if (client.isOpen) await client.disconnect();
    };
  } catch {
    publisher = undefined;
  }
}

async function stopPublisher() {
  publisher = undefined;
  await shutdown?.();
  shutdown = undefined;
}

function samplePublisher() {
  if (!publisher) return null;
  if (sampleRate < 1 && Math.random() >= sampleRate) {
    sampledOut.inc({ instance: env.instanceName });
    return null;
  }
  return publisher.enqueue;
}

module.exports = { makePublisher, startPublisher, stopPublisher, samplePublisher };
