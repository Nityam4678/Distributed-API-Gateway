const mongoose = require('mongoose');
const { getRedisClient } = require('../../config/redis');
const env = require('../../config/env');
const { disconnected } = require('../chaos/dependencies');
const { gatewayOffline } = require('../chaos/faults');

async function buildHealthPayload() {
  const redisClient = getRedisClient();
  const redisStatus = redisClient.isReady && !disconnected('redis') ? 'up' : 'down';
  const mongoStatus = mongoose.connection.readyState === 1 && !disconnected('mongodb') ? 'up' : 'down';
  const overallStatus = gatewayOffline(env.instanceName) ? 'offline' : redisStatus === 'up' && mongoStatus === 'up' ? 'ok' : 'degraded';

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
