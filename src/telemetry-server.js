const http = require('node:http');
const { Server } = require('socket.io');
const env = require('./config/env');
const logger = require('./config/logger');
const { requireSigningSecret } = require('./common/security/jwt');
const { connectMongo, disconnectMongo } = require('./config/mongo');
const { getHealth } = require('./modules/observability/services/health');
const { createTelemetryConnection } = require('./modules/telemetry/redis');
const { authorizeSocket, stillAuthorized, allowedOrigins } = require('./modules/telemetry/authorization');
const { attachRelay } = require('./modules/telemetry/relay');
const { statusObserver } = require('./modules/telemetry/health-observer');
const { channel, path } = require('./modules/telemetry/protocol');

requireSigningSecret();
const origins = allowedOrigins(process.env.TELEMETRY_ALLOWED_ORIGINS || 'http://localhost,http://localhost:5173,http://127.0.0.1:5173');
const port = Number(process.env.TELEMETRY_PORT || 3100);
const subscriber = createTelemetryConnection();
let subscribed = false;
let closing = false;
const server = http.createServer((req, res) => {
  if (req.method !== 'GET' || req.url !== '/health') {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(subscribed && subscriber.isReady ? 200 : 503, { 'Cache-Control': 'no-store' }).end();
});
const io = new Server(server, {
  path,
  serveClient: false,
  transports: ['websocket'],
  connectTimeout: 5000,
  maxHttpBufferSize: 8192,
  perMessageDeflate: false,
  allowRequest: (req, done) => done(null, origins.has(req.headers.origin) && io.engine.clientsCount < 64)
});
const relay = attachRelay(io, {
  authorize: authorizeSocket, revalidate: stillAuthorized, redisReady: () => subscribed && subscriber.isReady
});
const observer = statusObserver(getHealth, relay.ingest, (message) => logger.warn(message));
let subscribing = false;

async function subscribe() {
  if (subscribed || subscribing || closing) return;
  subscribing = true;
  try {
    if (!subscriber.isOpen) await subscriber.connect();
    if (!closing && subscriber.isReady) {
      await subscriber.subscribe(channel, relay.receive);
      subscribed = true;
    }
  } catch {
    // A later tick retries initial connection or subscription.
  } finally {
    subscribing = false;
  }
}

const redisRetry = setInterval(() => void subscribe(), 1000).unref();
const healthTimer = setInterval(() => void observer.check(), 8000).unref();
void subscribe();
void observer.check();
void connectMongo().catch(() => {
  logger.error('Telemetry authorization database is unavailable');
  void shutdown(1);
});
server.on('error', (error) => {
  logger.error('Telemetry listener failed', { code: error.code });
  void shutdown(1);
});
server.listen(port, () => logger.info('Telemetry relay listening', { port, env: env.nodeEnv }));

async function shutdown(code = 0) {
  if (closing) return;
  closing = true;
  clearInterval(redisRetry);
  clearInterval(healthTimer);
  observer.stop();
  relay.close();
  await new Promise((resolve) => io.close(resolve));
  await Promise.allSettled([disconnectMongo(), subscriber.isOpen ? subscriber.disconnect() : undefined]);
  process.exit(code);
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
