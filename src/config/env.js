const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

function parsePort(value) {
  const port = Number.parseInt(value || '3000', 10);

  if (Number.isNaN(port) || port <= 0) {
    throw new Error('PORT must be a positive integer');
  }

  return port;
}


function parsePositiveInt(value, fallback) {
  const parsed = Number.parseInt(value ?? fallback, 10);

  if (Number.isNaN(parsed) || parsed <= 0) {
    throw new Error('Rate limit configuration values must be positive integers');
  }

  return parsed;
}

function parseRateLimitAlgorithm(value) {
  const normalized = String(value || 'fixed-window').toLowerCase();
  const supportedAlgorithms = new Set(['fixed-window', 'sliding-window', 'token-bucket']);

  if (!supportedAlgorithms.has(normalized)) {
    throw new Error('RATE_LIMIT_ALGORITHM must be one of: fixed-window, sliding-window, token-bucket');
  }

  return normalized;
}

const nodeEnv = process.env.NODE_ENV || 'development';
const env = {
  nodeEnv,
  port: parsePort(process.env.PORT),
  apiPrefix: process.env.API_PREFIX || '/api/v1',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  logLevel: process.env.LOG_LEVEL || (nodeEnv === 'production' ? 'info' : 'debug'),
  mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/distributed_api_gateway',
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  authServiceUrl: process.env.AUTH_SERVICE_URL || 'http://localhost:4001',
  userServiceUrl: process.env.USER_SERVICE_URL || 'http://localhost:4002',
  catalogServiceUrl: process.env.CATALOG_SERVICE_URL || 'http://localhost:4003',
  orderServiceUrl: process.env.ORDER_SERVICE_URL || 'http://localhost:4004',
  paymentServiceUrl: process.env.PAYMENT_SERVICE_URL || 'http://localhost:4005',
  gatewayResponseFormat: process.env.GATEWAY_RESPONSE_FORMAT !== 'false',
  rateLimitEnabled: process.env.RATE_LIMIT_ENABLED !== 'false',
  rateLimitAlgorithm: parseRateLimitAlgorithm(process.env.RATE_LIMIT_ALGORITHM),
  rateLimitWindowMs: parsePositiveInt(process.env.RATE_LIMIT_WINDOW_MS, '60000'),
  rateLimitLimit: parsePositiveInt(process.env.RATE_LIMIT_LIMIT || process.env.RATE_LIMIT_MAX_REQUESTS, '100'),
  cacheEnabled: process.env.CACHE_ENABLED !== 'false',
  cacheTtlSeconds: parsePositiveInt(process.env.CACHE_TTL_SECONDS, '60'),
  cacheInvalidationEnabled: process.env.CACHE_INVALIDATION_ENABLED !== 'false',
  instanceName: process.env.INSTANCE_NAME || 'api-server',
  jwtSecret: process.env.JWT_SECRET || (nodeEnv === 'production' ? undefined : 'dev-only-jwt-secret'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '15m',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d'
};

if (!env.jwtSecret) {
  throw new Error('JWT_SECRET is required in production');
}

module.exports = env;