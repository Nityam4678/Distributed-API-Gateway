const client = require('prom-client');
const os = require('os');

client.collectDefaultMetrics({
  prefix: 'gateway_'
});

const httpRequestsTotal = new client.Counter({
  name: 'gateway_http_requests_total',
  help: 'Total number of HTTP requests received by the gateway',
  labelNames: ['method', 'route', 'status_code', 'instance']
});

const httpRequestLatencyMs = new client.Histogram({
  name: 'gateway_http_request_latency_ms',
  help: 'HTTP request latency in milliseconds',
  labelNames: ['method', 'route', 'status_code', 'instance'],
  buckets: [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000]
});

const blockedRequestsTotal = new client.Counter({
  name: 'gateway_blocked_requests_total',
  help: 'Total number of blocked requests',
  labelNames: ['reason', 'service', 'instance']
});

const cacheRequestsTotal = new client.Counter({
  name: 'gateway_cache_requests_total',
  help: 'Total cache lookups in the gateway',
  labelNames: ['result', 'service', 'instance']
});

const redisOperationsTotal = new client.Counter({
  name: 'gateway_redis_operations_total',
  help: 'Total Redis operations executed by the gateway',
  labelNames: ['operation', 'instance']
});

const redisErrorsTotal = new client.Counter({
  name: 'gateway_redis_errors_total',
  help: 'Total Redis errors observed by the gateway',
  labelNames: ['operation', 'instance']
});

const processMemoryBytes = new client.Gauge({
  name: 'gateway_process_memory_bytes',
  help: 'Process memory usage in bytes',
  labelNames: ['type', 'instance']
});

const processCpuPercent = new client.Gauge({
  name: 'gateway_process_cpu_percent',
  help: 'Approximate process CPU usage percentage',
  labelNames: ['instance']
});

function getInstanceLabel(req) {
  return req?.get?.('x-api-server') || process.env.INSTANCE_NAME || 'gateway';
}

function observeRequest({ method, route, statusCode, latencyMs, instance }) {
  httpRequestsTotal.inc({ method, route, status_code: String(statusCode), instance });
  httpRequestLatencyMs.observe({ method, route, status_code: String(statusCode), instance }, latencyMs);
}

function recordBlockedRequest({ reason, service, instance }) {
  blockedRequestsTotal.inc({ reason, service, instance });
}

function recordCacheEvent({ result, service, instance }) {
  cacheRequestsTotal.inc({ result, service, instance });
}

function recordRedisOperation(operation, instance = process.env.INSTANCE_NAME || 'gateway') {
  redisOperationsTotal.inc({ operation, instance });
}

function recordRedisError(operation, instance = process.env.INSTANCE_NAME || 'gateway') {
  redisErrorsTotal.inc({ operation, instance });
}

function refreshProcessMetrics(instance = process.env.INSTANCE_NAME || 'gateway') {
  const memoryUsage = process.memoryUsage();
  processMemoryBytes.set({ type: 'rss', instance }, memoryUsage.rss);
  processMemoryBytes.set({ type: 'heapTotal', instance }, memoryUsage.heapTotal);
  processMemoryBytes.set({ type: 'heapUsed', instance }, memoryUsage.heapUsed);
  processMemoryBytes.set({ type: 'external', instance }, memoryUsage.external);

  const loadAverage = os.loadavg()[0] || 0;
  processCpuPercent.set({ instance }, Number((loadAverage * 100).toFixed(2)));
}

async function getMetrics() {
  refreshProcessMetrics();
  return client.register.metrics();
}

module.exports = {
  getInstanceLabel,
  observeRequest,
  recordBlockedRequest,
  recordCacheEvent,
  recordRedisOperation,
  recordRedisError,
  refreshProcessMetrics,
  getMetrics
};