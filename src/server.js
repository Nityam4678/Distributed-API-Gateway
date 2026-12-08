const app = require('./app');
const env = require('./config/env');
const logger = require('./config/logger');
const { requireSigningSecret } = require('./common/security/jwt');
const { connectMongo, disconnectMongo } = require('./config/mongo');
const { connectRedis, disconnectRedis } = require('./config/redis');
const { startPublisher, stopPublisher } = require('./modules/telemetry/publisher');
const { startFaultReaders } = require('./modules/chaos/dependencies');

let server;
let stopFaultReaders;

requireSigningSecret();

async function shutdown(signal) {
  logger.info({ signal }, 'Shutdown signal received');

  if (server) {
    const deadline = setTimeout(() => server.closeAllConnections(), 8000).unref();
    try { await new Promise((resolve) => server.close(resolve)); }
    finally { clearTimeout(deadline); }
  }

  await Promise.allSettled([
    stopPublisher(),
    disconnectRedis(),
    disconnectMongo()
  ]);
  stopFaultReaders?.();

  process.exit(0);
}

async function start() {
  try {
    stopFaultReaders = await startFaultReaders();
    await Promise.all([
      connectMongo(),
      connectRedis()
    ]);

    server = app.listen(env.port, () => {
      startPublisher();
      logger.info({ port: env.port, env: env.nodeEnv }, 'Server started');
    });
    server.headersTimeout = 10_000;
    server.requestTimeout = 30_000;
  } catch (error) {
    logger.fatal({ err: error }, 'Failed to start server');
    process.exit(1);
  }
}

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('unhandledRejection', (error) => {
  logger.error({ err: error }, 'Unhandled promise rejection');
});

process.on('uncaughtException', (error) => {
  logger.fatal({ err: error }, 'Uncaught exception');
  void shutdown('uncaughtException');
});

void start();
