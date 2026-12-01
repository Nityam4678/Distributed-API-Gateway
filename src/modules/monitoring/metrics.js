const client = require('prom-client');
const env = require('../../config/env');
const { getRegisteredServices } = require('../../gateway/config/service-registry');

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

const allowedRequestsTotal = new client.Counter({
  name: 'gateway_rate_limit_allowed_total',
  help: 'Requests allowed by a gateway rate limiter evaluation',
  labelNames: ['service', 'instance']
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
  help: 'Process CPU use as a percentage of one logical CPU since the preceding sample',
  labelNames: ['instance']
});

const instance = env.instanceName;
for (const service of getRegisteredServices()) {
  if (service.rateLimited && env.rateLimitEnabled) {
    for (const reason of ['rate_limit', 'limiter_unavailable']) blockedRequestsTotal.inc({ reason, service: service.name, instance }, 0);
    allowedRequestsTotal.inc({ service: service.name, instance }, 0);
  }
  for (const result of ['hit', 'miss']) cacheRequestsTotal.inc({ result, service: service.name, instance }, 0);
}
redisErrorsTotal.inc({ operation: 'client_error', instance }, 0);
let previousCpu = process.cpuUsage();
let previousTime = process.hrtime.bigint();

function observeRequest({ method, route, statusCode, latencyMs }) {
  httpRequestsTotal.inc({ method, route, status_code: String(statusCode), instance });
  httpRequestLatencyMs.observe({ method, route, status_code: String(statusCode), instance }, latencyMs);
}

function recordBlockedRequest({ reason, service }) {
  blockedRequestsTotal.inc({ reason, service, instance });
}

function recordAllowedRequest(service) {
  allowedRequestsTotal.inc({ service, instance });
}

function recordCacheEvent({ result, service }) {
  cacheRequestsTotal.inc({ result, service, instance });
}

function recordRedisOperation(operation) {
  redisOperationsTotal.inc({ operation, instance });
}

function recordRedisError(operation) {
  redisErrorsTotal.inc({ operation, instance });
}

function refreshProcessMetrics() {
  const memoryUsage = process.memoryUsage();
  processMemoryBytes.set({ type: 'rss', instance }, memoryUsage.rss);
  processMemoryBytes.set({ type: 'heapTotal', instance }, memoryUsage.heapTotal);
  processMemoryBytes.set({ type: 'heapUsed', instance }, memoryUsage.heapUsed);
  processMemoryBytes.set({ type: 'external', instance }, memoryUsage.external);

  const now = process.hrtime.bigint();
  const elapsedMicroseconds = Number(now - previousTime) / 1000;
  if (elapsedMicroseconds >= 1_000_000) {
    const cpu = process.cpuUsage();
    const used = cpu.user - previousCpu.user + cpu.system - previousCpu.system;
    processCpuPercent.set({ instance }, 100 * used / elapsedMicroseconds);
    previousCpu = cpu;
    previousTime = now;
  }
}

async function getMetrics() {
  refreshProcessMetrics();
  return client.register.metrics();
}

module.exports = {
  observeRequest,
  recordBlockedRequest,
  recordAllowedRequest,
  recordCacheEvent,
  recordRedisOperation,
  recordRedisError,
  refreshProcessMetrics,
  getMetrics
};