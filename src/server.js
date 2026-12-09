const app = require('./app');
const env = require('./config/env');
const logger = require('./config/logger');
const { requireSigningSecret } = require('./common/security/jwt');
const { connectMongo, disconnectMongo } = require('./config/mongo');
const { connectRedis, disconnectRedis } = require('./config/redis');
const { startPublisher, stopPublisher } = require('./modules/telemetry/publisher');
const { startFaultReaders } = require('./modules/chaos/dependencies');

let server;
let closing = false;
let stopFaultReaders;

requireSigningSecret();

async function shutdown(signal, code = 0) {
  if (closing) return;
  closing = true;
  logger.info('Shutdown signal received', { signal });
  const deadline = setTimeout(() => process.exit(1), 10_000).unref();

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

  clearTimeout(deadline);
  process.exit(code);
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
      logger.info('Server started', { port: env.port, env: env.nodeEnv });
    });
    server.on('error', (error) => {
      logger.error('Gateway listener failed', { code: error.code });
      void shutdown('listenerError', 1);
    });
    server.headersTimeout = 10_000;
    server.requestTimeout = 30_000;
  } catch (error) {
    logger.error('Failed to start server', { code: error.code, name: error.name });
    await shutdown('startupFailure', 1);
  }
}

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('unhandledRejection', (error) => {
  logger.error('Unhandled promise rejection', { err: error });
  void shutdown('unhandledRejection', 1);
});

process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception', { err: error });
  void shutdown('uncaughtException', 1);
});

void start();
