const { createClient } = require('redis');
const env = require('./env');
const logger = require('./logger');

let client;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withRetry(operation, label, attempts = 5, delayMs = 1000) {
  let lastError;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      logger.warn({ err: error, attempt, attempts, label }, `${label} connection attempt failed`);

      if (attempt < attempts) {
        await sleep(delayMs * attempt);
      }
    }
  }

  throw lastError;
}

function getRedisClient() {
  if (!client) {
    client = createClient({ url: env.redisUrl });

    client.on('error', (error) => {
      logger.error({ err: error }, 'Redis client error');
    });
  }

  return client;
}

async function connectRedis() {
  const redisClient = getRedisClient();

  if (!redisClient.isOpen) {
    await withRetry(() => redisClient.connect(), 'Redis');
    logger.info({ redisUrl: env.redisUrl }, 'Redis connected');
  }

  return redisClient;
}

async function disconnectRedis() {
  if (client && client.isOpen) {
    await client.quit();
    logger.info('Redis disconnected');
  }
}

module.exports = {
  getRedisClient,
  connectRedis,
  disconnectRedis
};