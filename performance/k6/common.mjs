import http from 'k6/http';
import { sleep } from 'k6';
import { Counter } from 'k6/metrics';
import crypto from 'k6/crypto';

http.setResponseCallback(http.expectedStatuses({ min: 200, max: 299 }, 429));

const totalRequests = new Counter('total_requests');
const successfulRequests = new Counter('successful_requests');
const blockedRequests = new Counter('blocked_requests');
const clientErrors = new Counter('client_errors');
const serverErrors = new Counter('server_errors');
const lab = __ENV.NEXUS_LAB === 'true';
const labOutcome = lab ? new Counter('nexus_outcome') : null;

function normalizeBaseUrl(value) {
  return String(value || 'http://localhost').replace(/\/+$/, '');
}

function parsePositiveNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function formatNumber(value, digits = 2) {
  return Number(value || 0).toFixed(digits);
}

function getScenarioDuration() {
  return __ENV.DURATION || '10s';
}

function getPauseSeconds() {
  return parsePositiveNumber(__ENV.PAUSE_SECONDS, 0.1);
}

function getBaseUrl() {
  return normalizeBaseUrl(__ENV.BASE_URL || 'http://host.docker.internal:80');
}

function getTargetPath() {
  return __ENV.TARGET_PATH || '/api/v1/catalog';
}

function getLoadTestIdentity() {
  if (lab) return `nexus-lab-${__ENV.LOAD_TEST_ID}-${__VU}`;
  return __ENV.LOAD_TEST_ID || `k6-vu-${__VU}`;
}

function loadTestHeaders() {
  const identity = getLoadTestIdentity();
  const key = __ENV.NEXUS_LAB_SIGNING_KEY;
  return { 'X-Load-Test-ID': identity, ...(lab && key ? {
    'X-Nexus-Lab-Proof': crypto.hmac('sha256', key, `nexus-rate-limit:${identity}`, 'hex')
  } : {}) };
}

function getScenarioLabel(users) {
  return `${users}-users`;
}

function getReportsDirectory() {
  return __ENV.REPORTS_DIR || '/scripts/performance/reports';
}

function recordResponseCategory(response) {
  const status = response?.status;
  const failedTransport = !response || status === 0;

  if (failedTransport) {
    serverErrors.add(1);
    return 'server';
  }

  if (status >= 200 && status <= 299) {
    successfulRequests.add(1);
    return 'success';
  }

  if (status === 429) {
    blockedRequests.add(1);
    return 'blocked';
  }

  if ((lab ? status >= 300 : status >= 400) && status <= 499) {
    clientErrors.add(1);
    return 'client';
  }

  if (status >= 500 && status <= 599) {
    serverErrors.add(1);
    return 'server';
  }

  throw new Error(`Unexpected HTTP status ${status} for ${getBaseUrl()}${getTargetPath()}`);
}

function validateCategoryTotals({ requests, successful, blocked, client, server, scenarioName }) {
  const totalCategorized = successful + blocked + client + server;

  if (totalCategorized !== requests) {
    throw new Error(
      `Category totals do not match total requests for ${scenarioName}: ` +
      `success=${successful}, blocked=${blocked}, client=${client}, server=${server}, total=${requests}`
    );
  }
}

export function createOptions(users) {
  if (lab) {
    const vus = Number(__ENV.NEXUS_VUS);
    const ramp = Number.parseInt(__ENV.NEXUS_RAMP, 10);
    const duration = Number.parseInt(getScenarioDuration(), 10);
    return {
      scenarios: { nexus: ramp ? { executor: 'ramping-vus', startVUs: 0,
        stages: [{ duration: `${ramp}s`, target: vus }, { duration: `${duration - ramp}s`, target: vus }],
        gracefulRampDown: '0s', gracefulStop: '5s' }
        : { executor: 'constant-vus', vus, duration: `${duration}s`, gracefulStop: '5s' } },
      rps: Number(__ENV.NEXUS_MAX_RPS), maxRedirects: 0, discardResponseBodies: true,
      summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(95)', 'p(99)'],
      systemTags: ['status', 'method', 'scenario']
    };
  }
  return {
    scenarios: {
      [getScenarioLabel(users)]: {
        executor: 'constant-vus',
        vus: users,
        duration: getScenarioDuration(),
        gracefulStop: '15s'
      }
    },
    insecureSkipTLSVerify: true,
    noConnectionReuse: false
  };
}

export default function gatewayLoadTest() {
  const response = http.get(`${getBaseUrl()}${getTargetPath()}`, {
    ...(lab ? { timeout: '4s', redirects: 0 } : {}),
    headers: loadTestHeaders(),
    tags: {
      test_type: 'gateway-performance',
      target: getTargetPath()
    }
  });

  totalRequests.add(1);
  const outcome = recordResponseCategory(response);
  if (lab) {
    const gateway = response.headers?.['X-Nexus-Gateway'];
    const cache = response.headers?.['X-Nexus-Cache'];
    labOutcome.add(1, { outcome,
      gateway: ['gateway', 'api1', 'api2'].includes(gateway) ? gateway : 'unobserved',
      cache: ['hit', 'miss', 'error'].includes(cache) ? cache : 'unobserved' });
  }

  sleep(getPauseSeconds());
}

function metricValue(data, name, key) {
  return data.metrics?.[name]?.values?.[key] ?? 0;
}

function renderReport(data, scenarioName, users) {
  const baseUrl = getBaseUrl();
  const targetPath = getTargetPath();
  const duration = getScenarioDuration();
  const requests = metricValue(data, 'http_reqs', 'count');
  const throughput = metricValue(data, 'http_reqs', 'rate');
  const latencyAvg = data.metrics?.http_req_duration?.values?.avg ?? 0;
  const latencyMedian = data.metrics?.http_req_duration?.values?.med ?? 0;
  const latencyMin = data.metrics?.http_req_duration?.values?.min ?? 0;
  const latencyMax = data.metrics?.http_req_duration?.values?.max ?? 0;
  const latencyP90 = data.metrics?.http_req_duration?.values?.['p(90)'] ?? 0;
  const latencyP95 = data.metrics?.http_req_duration?.values?.['p(95)'] ?? 0;
  const latencyP99 = data.metrics?.http_req_duration?.values?.['p(99)'] ?? 0;
  const successful = metricValue(data, 'successful_requests', 'count');
  const blocked = metricValue(data, 'blocked_requests', 'count');
  const client = metricValue(data, 'client_errors', 'count');
  const server = metricValue(data, 'server_errors', 'count');
  const successRate = requests > 0 ? (successful / requests) * 100 : 0;
  const errorRate = requests > 0 ? ((client + server) / requests) * 100 : 0;
  const blockedRate = requests > 0 ? (blocked / requests) * 100 : 0;
  const limiterEffectiveness = blockedRate;

  return [
    '# Gateway Performance Test Report',
    '',
    `Scenario: ${scenarioName}`,
    `Virtual Users: ${users}`,
    `Duration: ${duration}`,
    `Target: ${baseUrl}${targetPath}`,
    '',
    '## Throughput',
    '',
    '| Metric | Value |',
    '| --- | ---: |',
    `| Throughput (requests/sec) | ${formatNumber(throughput, 2)} |`,
    `| Total Requests | ${formatNumber(requests, 0)} |`,
    '',
    '## Latency',
    '',
    '| Metric | Value |',
    '| --- | ---: |',
    `| Average | ${formatNumber(latencyAvg, 2)} ms |`,
    `| Median | ${formatNumber(latencyMedian, 2)} ms |`,
    `| Min | ${formatNumber(latencyMin, 2)} ms |`,
    `| Max | ${formatNumber(latencyMax, 2)} ms |`,
    `| P90 | ${formatNumber(latencyP90, 2)} ms |`,
    `| P95 | ${formatNumber(latencyP95, 2)} ms |`,
    `| P99 | ${formatNumber(latencyP99, 2)} ms |`,
    '',
    '## Request Statistics',
    '',
    '| Metric | Value |',
    '| --- | ---: |',
    `| Successful Requests | ${formatNumber(successful, 0)} |`,
    `| Blocked Requests (429) | ${formatNumber(blocked, 0)} |`,
    `| Client Errors (4xx except 429) | ${formatNumber(client, 0)} |`,
    `| Server Errors (5xx) | ${formatNumber(server, 0)} |`,
    `| Total Requests | ${formatNumber(requests, 0)} |`,
    '',
    '## Error Rate',
    '',
    `- Success Rate: ${formatNumber(successRate, 2)}%`,
    `- Error Rate: ${formatNumber(errorRate, 2)}%`,
    '',
    '## Rate Limiter Effectiveness',
    '',
    `- Blocked Requests / Total Requests: ${formatNumber(blockedRate, 2)}%`,
    `- Blocked Requests (429): ${formatNumber(blocked, 0)}`,
    '',
    '## Recommendations',
    '',
    blockedRate > 0
      ? '- The rate limiter is actively protecting the gateway. Review whether the limit is too strict if blocked traffic is expected.'
      : '- The rate limiter did not trigger. Increase load or lower the threshold if you want to validate blocked-request behavior.' ,
    server > 0
      ? '- Investigate server-side latency and upstream dependency health because 5xx responses were observed.'
      : '- No server errors were observed. Keep monitoring upstream health as concurrency increases.' ,
    client > 0
      ? '- Review request generation and route selection because client errors were observed outside 429 rate limiting.'
      : '- No client errors were observed outside 429 responses.'
  ].join('\n');
}

export function createHandleSummary(scenarioName, users) {
  return function handleSummary(data) {
    const requests = metricValue(data, 'http_reqs', 'count');
    const successful = metricValue(data, 'successful_requests', 'count');
    const blocked = metricValue(data, 'blocked_requests', 'count');
    const client = metricValue(data, 'client_errors', 'count');
    const server = metricValue(data, 'server_errors', 'count');

    validateCategoryTotals({
      requests,
      successful,
      blocked,
      client,
      server,
      scenarioName
    });

    if (lab) {
      for (const [name, count] of [['client_errors', client], ['server_errors', server], ['blocked_requests', blocked]]) {
        data.metrics[name] ??= { values: { count } };
      }
      return { [__ENV.NEXUS_SUMMARY]: JSON.stringify(data) };
    }

    const report = renderReport(data, scenarioName, users);
    const throughput = metricValue(data, 'http_reqs', 'rate');
    const latencyAvg = data.metrics?.http_req_duration?.values?.avg ?? 0;
    const latencyP95 = data.metrics?.http_req_duration?.values?.['p(95)'] ?? 0;
    const successRate = requests > 0 ? (successful / requests) * 100 : 0;

    return {
      stdout: [
        `✓ Throughput: ${formatNumber(throughput, 2)} req/s`,
        `✓ Avg Latency: ${formatNumber(latencyAvg, 2)} ms`,
        `✓ P95: ${formatNumber(latencyP95, 2)} ms`,
        `✓ Success Rate: ${formatNumber(successRate, 2)}%`,
        `✓ Blocked Requests: ${formatNumber(blocked, 0)}`,
        `✓ Server Errors: ${formatNumber(server, 0)}`,
        `✓ Client Errors: ${formatNumber(client, 0)}`
      ].join('\n'),
      [`${getReportsDirectory()}/${scenarioName}.md`]: report,
      [`${getReportsDirectory()}/${scenarioName}.json`]: JSON.stringify(data, null, 2)
    };
  };
}
