const { createClient } = require('redis');
const env = require('../../config/env');

function createTelemetryConnection() {
  const client = createClient({
    url: process.env.TELEMETRY_REDIS_URL || env.redisUrl,
    disableOfflineQueue: true,
    commandsQueueMaxLength: 4,
    socket: { connectTimeout: 1800, reconnectStrategy: (tries) => Math.min(250 * (tries + 1), 4000) }
  });
  // The connection retries independently of the gateway command client.
  client.on('error', () => {});
  return client;
}

module.exports = { createTelemetryConnection };
