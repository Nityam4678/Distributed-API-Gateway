const fs = require('node:fs');
const path = require('node:path');

function median(values) {
  return [...values].sort((a, b) => a - b)[1];
}

function summarize(directory, mode) {
  const runs = [1, 2, 3].map((round) => {
    const report = JSON.parse(fs.readFileSync(path.join(directory, `${mode}-${round}.json`), 'utf8'));
    const p95Ms = report.metrics?.http_req_duration?.values?.['p(95)'];
    const p99Ms = report.metrics?.http_req_duration?.values?.['p(99)'];
    const requestsPerSecond = report.metrics?.http_reqs?.values?.rate;
    const errorRate = report.metrics?.http_req_failed?.values?.rate;
    if (![p95Ms, p99Ms, requestsPerSecond, errorRate].every(Number.isFinite) || p95Ms <= 0 || requestsPerSecond <= 0) {
      throw new Error(`Incomplete telemetry ${mode} run ${round}`);
    }
    return { p95Ms, p99Ms, requestsPerSecond, errorRate };
  });
  return Object.fromEntries(Object.keys(runs[0]).map((key) => [key, median(runs.map((run) => run[key]))]));
}

const directory = process.argv[2] || 'benchmark-results';
const off = summarize(directory, 'off');
const on = summarize(directory, 'on');
const p95DeltaMs = on.p95Ms - off.p95Ms;
const output = { off, on, p95DeltaMs, p95DeltaPercent: 100 * p95DeltaMs / off.p95Ms,
  throughputDeltaPercent: 100 * (on.requestsPerSecond - off.requestsPerSecond) / off.requestsPerSecond };
const budgetMs = Math.max(5, off.p95Ms * 0.25);
fs.writeFileSync(path.join(directory, 'telemetry-overhead.json'), JSON.stringify({ ...output, budgetMs }, null, 2) + '\n');
console.log(JSON.stringify(output, null, 2));
if (p95DeltaMs > budgetMs) process.exitCode = 1;
