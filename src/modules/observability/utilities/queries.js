const { gatewayTargets, knownServices } = require('./deployment');

const group = 'instance,gateway_node';
const safeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const selector = 'job="gateway",instance=~' + JSON.stringify(gatewayTargets.map(({ target }) => safeRegex(target)).join('|'));
const routePattern = ['unmatched', ...knownServices.map(({ prefix }) => safeRegex(prefix) + '([/?].*)?')].join('|');
const route = 'route=~' + JSON.stringify(routePattern);
const http = (...labels) => [route, ...labels];
const up = 'up{' + selector + '}';
const metric = (name, labels) => name + '{' + [selector, ...labels].join(',') + '}';
const sum = (expression, by = '') => (by ? 'sum by (' + by + ')' : 'sum') + '(' + expression + ')';
const tracked = (expression) => '(' + expression + ' and on(instance,gateway_node) (' + up + ' == 1))';
const counter = (name, labels, by, window, operation = 'rate', live = true) => {
  const expression = operation + '(' + metric(name, labels) + '[' + window + '])';
  return sum(live ? tracked(expression) : expression, by);
};
const requests = (labels = [], by, window = '5m', op = 'rate') =>
  counter('gateway_http_requests_total', http(...labels), by, window, op, op === 'rate');
const hits = (by) => counter('gateway_cache_requests_total', ['result="hit"'], by, '5m');
const lookups = (by) => counter('gateway_cache_requests_total', ['result=~"hit|miss"'], by, '5m');
const blocked = (by, window = '5m', op = 'rate') =>
  counter('gateway_blocked_requests_total', ['reason="rate_limit"'], by, window, op, op === 'rate');

function ratio(part, total) {
  return '100 * ((' + part + ') or (0 * (' + total + '))) / ((' + total + ') > 0)';
}

function latency(percentile, by = '') {
  const buckets = counter('gateway_http_request_latency_ms_bucket', http(), by ? 'le,' + by : 'le', '5m');
  return 'histogram_quantile(' + percentile + ', ' + buckets + ')';
}

function gauge(name, labels = []) {
  return 'max by (' + group + ') (' + tracked(metric(name, labels)) + ')';
}

const trend = {
  rate: requests(),
  success: ratio(requests(['status_code=~"2.."']), requests()),
  p50: latency(0.5),
  p99: latency(0.99),
  error: ratio(requests(['status_code=~"5.."']), requests()),
  p95: latency(0.95),
  hit: ratio(hits(), lookups()),
  blockedRate: blocked()
};

function summary(window) {
  return {
    ...trend,
    cacheHits: counter('gateway_cache_requests_total', ['result="hit"'], '', window, 'increase', false),
    cacheMisses: counter('gateway_cache_requests_total', ['result="miss"'], '', window, 'increase', false),
    allowedCount: counter('gateway_rate_limit_allowed_total', [], '', window, 'increase', false),
    blockedReasons: counter('gateway_blocked_requests_total', ['reason=~"rate_limit|limiter_unavailable"'], 'reason', window, 'increase', false),
    instanceError: ratio(requests(['status_code=~"5.."'], group), requests([], group)),
    requests: requests([], '', window, 'increase'),
    cacheLookups: lookups(),
    redisOperations: counter('gateway_redis_operations_total', [], '', '5m'),
    redisErrors: counter('gateway_redis_errors_total', [], '', '5m'),
    blockedCount: blocked('', window, 'increase'),
    blockedByService: blocked('service', window, 'increase'),
    instanceRate: requests([], group),
    instanceRequests: requests([], group, window, 'increase'),
    instanceLatency: latency(0.95, group),
    instanceCpu: gauge('gateway_process_cpu_percent'),
    instanceMemory: gauge('gateway_process_memory_bytes', ['type="rss"']),
    up
  };
}

function tagged(queries) {
  return Object.entries(queries).map(([label, expression]) =>
    'label_replace((' + expression + '), "nexus_metric", "' + label + '", "__name__", ".*")'
  ).join(' or ');
}

module.exports = { summary, trend, tagged };
