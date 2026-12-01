const app = require('./app');
const env = require('./config/env');
const logger = require('./config/logger');
const { connectMongo, disconnectMongo } = require('./config/mongo');
const { connectRedis, disconnectRedis } = require('./config/redis');
const { startPublisher, stopPublisher } = require('./modules/telemetry/publisher');

let server;

async function shutdown(signal) {
  logger.info({ signal }, 'Shutdown signal received');

  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }

  await Promise.allSettled([
    stopPublisher(),
    disconnectRedis(),
    disconnectMongo()
  ]);

  process.exit(0);
}

async function start() {
  try {
    await Promise.all([
      connectMongo(),
      connectRedis()
    ]);

    server = app.listen(env.port, () => {
      startPublisher();
      logger.info({ port: env.port, env: env.nodeEnv }, 'Server started');
    });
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