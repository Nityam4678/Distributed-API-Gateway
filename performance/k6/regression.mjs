import http from 'k6/http';
import { check, fail, sleep } from 'k6';

const target = 'http://nginx/catalog?page=1&limit=10';
const mode = __ENV.NEXUS_BENCH_MODE;
const round = __ENV.NEXUS_BENCH_ROUND;
if (!['off', 'on'].includes(mode) || !/^[1-3]$/.test(round)) throw new Error('Select a telemetry mode and a round from 1 to 3');

export const options = {
  vus: 8,
  duration: '20s',
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)'],
  thresholds: { http_req_failed: ['rate<0.01'], http_req_duration: ['p(95)<200'], checks: ['rate>0.99'] }
};

export function setup() {
  let ready = false;
  for (let attempt = 0; attempt < 12; attempt++) {
    if (http.get(target, { timeout: '2s' }).status === 200) { ready = true; break; }
    sleep(1);
  }
  if (!ready) fail('Catalog did not become ready');
  for (let i = 0; i < 20; i++) {
    if (http.get(target).status !== 200) fail('Catalog must pass the warm-up before measurement');
    sleep(0.05);
  }
}

export default function () {
  const response = http.get(target, { tags: { name: 'catalog-regression' } });
  check(response, { 'catalog returned 200': (result) => result.status === 200 });
  sleep(0.025);
}

export function handleSummary(data) {
  return { [`/results/${mode}-${round}.json`]: JSON.stringify(data, null, 2),
    stdout: `Telemetry ${mode}, round ${round}: ${data.metrics.http_req_duration.values['p(95)']} ms P95\n` };
}
