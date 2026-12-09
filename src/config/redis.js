const { createClient } = require('redis');
const logger = require('./logger');
const { recordRedisOperation, recordRedisError } = require('../modules/monitoring');
const { redisUrl } = require('../modules/chaos/dependencies');
let client;

function getRedisClient() {
  if (!client) {
    // Bound initial startup, but keep recovering after an established connection drops.
    let connected = false;
    client = createClient({
      url: redisUrl(), disableOfflineQueue: true, commandsQueueMaxLength: 4096,
      socket: {
        connectTimeout: 3000,
        reconnectStrategy: (retries) => !connected && retries >= 4 ? false : Math.min(500 * (retries + 1), 5000)
      }
    });
    client.once('ready', () => { connected = true; });

    client.on('error', (error) => {
      logger.error('Redis client error', { code: error.code });
      recordRedisError('client_error');
    });
  }

  return client;
}

async function connectRedis() {
  const redisClient = getRedisClient();

  if (!redisClient.isOpen) {
    recordRedisOperation('connect');
    await redisClient.connect();
    logger.info('Redis connected');
  }

  return redisClient;
}

async function disconnectRedis() {
  if (client && client.isOpen) {
    recordRedisOperation('quit');
    if (client.isReady) await client.quit();
    else await client.disconnect();
    logger.info('Redis disconnected');
  }
}

module.exports = {
  getRedisClient,
  connectRedis,
  disconnectRedis
};
