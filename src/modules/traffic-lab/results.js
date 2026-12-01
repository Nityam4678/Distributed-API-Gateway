const instances = ['gateway', 'api1', 'api2'];
const number = (value) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);
const percent = (value, total) => total > 0 ? (value / total) * 100 : null;

function readSummary(report) {
  const metric = (name, field) => number(report.metrics?.[name]?.values?.[field]);
  const requests = metric('http_reqs', 'count');
  const clientErrors = metric('client_errors', 'count');
  const serverErrors = metric('server_errors', 'count');
  const successful = metric('successful_requests', 'count');
  const blocked = metric('blocked_requests', 'count');
  const errors = (clientErrors ?? 0) + (serverErrors ?? 0);
  // k6 omits counters with no samples. Totals can establish which historical omissions were zero.
  const reconciled = requests > 0 && (successful ?? 0) + (blocked ?? 0) + errors === requests;
  return { requests, rps: metric('http_reqs', 'rate'), blocked: blocked ?? (reconciled ? 0 : null),
    errorRate: reconciled || clientErrors !== null && serverErrors !== null ? percent(errors, requests) : null,
    latency: Object.fromEntries([['p50', 'med'], ['p95', 'p(95)'], ['p99', 'p(99)']].map(([label, key]) =>
      [label, requests ? metric('http_req_duration', key) : null])) };
}

function createProgress(startedAt) {
  let vus = null, vusTime = 0, requests = 0, errors = 0, blocked = 0, hits = 0, misses = 0, cacheErrors = 0;
  let statusSamples = 0, overflow = false;
  const counts = { gateway: 0, api1: 0, api2: 0, unobserved: 0 };
  const latencies = [];
  const buckets = new Map();
  let snapshotKey;
  let snapshot;
  return {
    ingest(line) {
      if (line.length > 4096 || line[0] !== '{') return;
      let point;
      try { point = JSON.parse(line); } catch { return; }
      if (point.type !== 'Point') return;
      const { value, tags, time } = point.data || {};
      const timeMs = Date.parse(time);
      if (number(value) === null || !Number.isFinite(timeMs)) return;
      if (point.metric === 'vus' && timeMs >= vusTime) { vus = value; vusTime = timeMs; }
      if (point.metric === 'nexus_outcome') {
        statusSamples++;
        if (tags?.outcome === 'blocked') blocked++;
        if (tags?.outcome === 'client' || tags?.outcome === 'server') errors++;
        counts[instances.includes(tags?.gateway) ? tags.gateway : 'unobserved']++;
        if (tags?.cache === 'hit') hits++;
        if (tags?.cache === 'miss') misses++;
        if (tags?.cache === 'error') cacheErrors++;
      }
      if (point.metric === 'http_req_duration') {
        if (latencies.length < 40_000) latencies.push(value);
        else overflow = true;
      }
      if (point.metric === 'http_reqs') {
        requests += value;
        const second = Math.floor((timeMs - startedAt) / 1000);
        if (second >= 0 && second < 90) buckets.set(second, (buckets.get(second) || 0) + value);
      }
    },
    read(now) {
      const second = Math.floor((now - startedAt) / 1000);
      const elapsed = Math.min(5, Math.max(0, second));
      const key = [second, vus, requests, statusSamples, latencies.length, overflow].join();
      if (key === snapshotKey) return snapshot;
      snapshotKey = key;
      const sorted = !overflow ? [...latencies].sort((a, b) => a - b) : [];
      const percentile = (fraction) => sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] ?? null;
      const recent = Array.from({ length: elapsed }, (_, i) => buckets.get(second - 1 - i) || 0).reduce((a, b) => a + b, 0);
      snapshot = { vus, requests: requests || null, rps: requests && elapsed ? recent / elapsed : null,
        errorRate: percent(errors, statusSamples), blocked: statusSamples ? blocked : null,
        latency: { p50: percentile(0.5), p95: percentile(0.95), p99: percentile(0.99) },
        instances: statusSamples ? { ...counts } : null,
        cache: hits + misses + cacheErrors ? { hits, misses, errors: cacheErrors, hitRatio: percent(hits, hits + misses) } : null };
      return snapshot;
    }
  };
}

module.exports = { readSummary, createProgress };
