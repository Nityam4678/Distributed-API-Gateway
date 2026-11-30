const mongoose = require('mongoose');
const { getRedisClient } = require('../../config/redis');
const env = require('../../config/env');

async function buildHealthPayload() {
  const redisClient = getRedisClient();
  const redisStatus = redisClient.isReady ? 'up' : 'down';
  const mongoStatus = mongoose.connection.readyState === 1 ? 'up' : 'down';
  const overallStatus = redisStatus === 'up' && mongoStatus === 'up' ? 'ok' : 'degraded';

  return {
    status: overallStatus,
    service: 'distributed-api-gateway',
    instance: env.instanceName,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    dependencies: {
      mongodb: {
        status: mongoStatus,
        readyState: mongoose.connection.readyState
      },
      redis: {
        status: redisStatus,
        open: redisClient.isOpen
      }
    }
  };
}

module.exports = {
  buildHealthPayload
};