const { getHealth } = require('../observability/services/health');
const { getMetrics, getTimeseries } = require('../observability/services/metrics');
const { getRecent } = require('../observability/services/traffic');
const { trace, mongoId } = require('../observability/services/records');
const { nodes, edges, gatewayTargets, knownServices } = require('../observability/utilities/deployment');
const trafficLab = require('../traffic-lab/config');
const env = require('../../config/env');
const { value, reportText } = require('./knowledge');

const nodeIds = new Set(nodes.map(({ id }) => id));
const gatewayIds = new Set(gatewayTargets.map(({ id }) => id));
const serviceIds = new Set(knownServices.map(({ id }) => id));
const statuses = new Set(['healthy', 'degraded', 'offline', 'unknown', 'undeployed']);

function nodeInQuestion(question) {
  const words = new Set(question.toLowerCase().match(/[a-z\d]+/g));
  for (const [name, id] of [['user', 'users'], ['order', 'orders'], ['payment', 'payments']]) {
    if (words.has(name) && words.has('service')) words.add(id);
  }
  const possible = [...nodeIds].filter((id) => id !== 'gateway' && words.has(id));
  return possible.length === 1 ? possible[0] : null;
}

function topicFor(question, prior = '') {
  function recognize(text) {
    if (/\b(incident|outage report)s?\b/i.test(text)) return 'incidents';
    if (/load[ -]?tests?|benchmark|\bk6\b/i.test(text)) return 'tests';
    if (/\b429\b|rate.?limit|throttl|block(ed|ing)/i.test(text)) return 'limits';
    if (/architecture|topology|designed|how does (nexus|the gateway) work/i.test(text)) return 'architecture';
    if (/health|unavailable|offline|degrad|\bdown\b/i.test(text)) return 'health';
    if (/cach(e|ing)|\bredis\b/i.test(text)) return 'cache';
    if (/latency|\bp9[59]\b|\bp50\b|slow|response time/i.test(text)) return 'latency';
    if (/most traffic|distribution|balanc|instance|throughput/i.test(text)) return 'traffic';
    if (/error|\b5xx\b|fail(ed|ure)/i.test(text)) return 'errors';
    return null;
  }
  return recognize(question) || (question.length <= 100 && recognize(prior)) || 'overview';
}

async function ownJobs(actor, signal, send = fetch) {
  if (!trafficLab.enabled || trafficLab.key.length < 32) return null;
  const result = await send('http://traffic-lab:3200/jobs', {
    method: 'GET', redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(2500)]),
    headers: { 'X-Nexus-Worker-Key': trafficLab.key, 'X-Nexus-Operator': actor }
  });
  if (!result.ok) { await result.body?.cancel(); throw new Error('Load-test history unavailable'); }
  return result.json();
}

const asTime = (v) => typeof v === 'string' && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() :
  Number.isFinite(v) && v > 0 && v < 8.64e15 ? new Date(v).toISOString() : null;
const none = () => Promise.resolve(null);
const optional = (run, ...args) => Promise.resolve().then(() => run(...args)).catch(() => null);
const p95 = (values) => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * 0.95) - 1] ?? null;
};
const delta = (a, b, unit) => Number.isFinite(a) && Number.isFinite(b) ? (b >= a ? '+' : '') + value(b - a, unit) : 'unavailable';

async function rateLimitTraces(rows, readTrace, signal) {
  const eligible = rows.filter(({ id }) => typeof id === 'string' && mongoId.test(id));
  const checked = await Promise.all(eligible.slice(0, 8).map(async (row) => {
    if (signal.aborted) return null;
    const result = await optional(readTrace, row.id);
    const events = (result?.events || []).filter(({ gatewayInstance, service, statusCode }) =>
      gatewayInstance === row.instance && service === row.service && statusCode === 429);
    const quota = events.some(({ type }) => type === 'rate_limit.blocked');
    const upstream = events.some(({ type }) => type === 'proxy.completed');
    return quota === upstream ? null : quota ? 'quota' : 'upstream';
  }));
  return { quota: checked.filter((item) => item === 'quota').length, upstream: checked.filter((item) => item === 'upstream').length,
    checked: checked.length };
}

async function observe({ topic, node, range }, { actor, signal }, readers = {}) {
  const health = readers.health ?? getHealth;
  const metrics = readers.metrics ?? getMetrics;
  const recent = readers.recent ?? getRecent;
  const trend = readers.trend ?? getTimeseries;
  const jobs = readers.jobs ?? ownJobs;
  const useMetrics = ['overview', 'latency', 'errors', 'limits', 'cache', 'traffic'].includes(topic);
  const [availability, stats, log, history, runs] = await Promise.all([
    ['overview', 'latency', 'health', 'errors'].includes(topic) ? optional(health) : none(),
    useMetrics ? optional(metrics, range) : none(),
    ['latency', 'errors', 'cache', 'limits'].includes(topic) ? optional(recent, range) : none(),
    topic === 'latency' ? optional(trend, range) : none(),
    topic === 'tests' ? optional(jobs, actor, signal) : none()
  ]);
  const evidence = [];
  const hypotheses = [];
  const gaps = [];
  function add(heading, text, source, time, ids = [], kind = 'observation') {
    const result = { id: `e${evidence.length + 1}`, kind, heading, text, source, at: asTime(time), nodes: ids.filter((id) => nodeIds.has(id)) };
    evidence.push(result);
    return result.id;
  }
  function hypothesis(text, ...includes) {
    if (includes.length && includes.every(Boolean)) hypotheses.push({ id: `h${hypotheses.length + 1}`, text, evidence: includes });
  }

  if (topic === 'architecture') {
    const connections = edges.filter(({ from, to, kind }) => node ? from === node || to === node : kind === 'Ingress');
    if (connections.length) {
      const links = connections.map(({ from, to }) => `${from} → ${to}`).join(', ');
      add(node ? 'Configured topology connections' : 'Configured ingress and gateway routing',
        `Configured paths: ${links}. Runtime availability comes from health probes.`, '/topology', new Date().toISOString(),
        node ? [node] : connections.flatMap(({ to }) => to));
    } else gaps.push('No configured topology connections matched this context.');
  }

  const healthRows = availability?.nodes?.filter(({ id, status }) => nodeIds.has(id) && statuses.has(status));
  const healthContext = node ? healthRows?.filter(({ id }) => id === node) : healthRows?.filter(({ id }) => id !== 'clients');
  const impacted = healthContext?.filter(({ status }) => status === 'offline' || status === 'degraded') ?? [];
  let healthId;
  if (healthContext?.length) {
    healthId = add('Observed health', healthContext.map(({ id, status }) => `${id}: ${status}`).join(', ') + '.',
      '/health', availability.observedAt, node ? [node] : impacted.map(({ id }) => id));
  } else if (['overview', 'latency', 'health', 'errors'].includes(topic)) gaps.push('A current health reading for this scope was unavailable.');

  const time = stats?.source?.observedAt;
  const snapshot = stats?.source?.state === 'no-samples' ? null : stats?.metrics;
  if (useMetrics && !stats) gaps.push('Prometheus metrics were unavailable.');
  if (stats?.source?.partial) gaps.push('Prometheus reported partial gateway coverage.');
  if (stats?.source?.state === 'no-samples') gaps.push('Prometheus returned no matching samples.');
  if (node && useMetrics) gaps.push('Prometheus values marked gateway-wide apply to the gateway fleet. Service-specific samples are labelled separately.');
  let latencyId;
  if (snapshot && ['latency', 'errors', 'overview'].includes(topic)) {
    latencyId = add('Gateway-wide metrics', `Over the latest 5-minute rate window, P50 ${value(snapshot.p50, ' ms')}, ` +
      `P95 ${value(snapshot.p95, ' ms')}, P99 ${value(snapshot.p99, ' ms')}, HTTP 5xx rate ${value(snapshot.error, '%')} ` +
      `and throughput ${value(snapshot.rate, ' req/s')}.`, '/metrics', time);
  }
  if (snapshot && (topic === 'traffic' || topic === 'overview')) {
    const rows = (stats.instances || []).filter(({ id, rate }) => gatewayIds.has(id) && Number.isFinite(rate)).sort((a, b) => b.rate - a.rate);
    if (rows.length) {
      const leaders = rows.filter(({ rate }) => rate === rows[0].rate).map(({ id }) => id);
      const lead = rows[0].rate > 0 ? `Highest measured rate: ${leaders.join(' and ')}. ` : '';
      add('Gateway traffic distribution', lead + rows.map(({ id, rate, trafficShare }) => `${id} ${value(rate, ' req/s')} (${value(trafficShare, '%')} of measured traffic)`).join(', ') +
        `. ${rows.length} of ${gatewayIds.size} gateway targets had throughput samples.`, '/instances', time, leaders);
    } else gaps.push('No per-instance throughput samples were available.');
  }
  let rateId;
  if (topic === 'limits') {
    const reason = (name) => stats.blockedReasons?.find(({ reason }) => reason === name)?.count;
    if (snapshot) {
      rateId = add('Gateway-wide rate-limit decisions', `Over ${range}, Prometheus estimated ${value(snapshot.blockedCount)} quota blocks, ` +
        `${value(reason('limiter_unavailable'))} limiter-unavailable decisions, and ${value(snapshot.allowedCount)} allowed decisions. ` +
        `Recent quota block rate ${value(snapshot.blockedRate, ' req/s')}.`, '/rate-limits', time);
      const target = stats.blockedByService?.find(({ id, count }) => id === node && Number.isFinite(count));
      if (target) add('Service quota blocks', `${target.id}: ${value(target.count)} estimated quota blocks over ${range}.`, '/rate-limits', time, [target.id]);
    }
    add('Configured rate-limit policy', `Rate limiting is ${env.rateLimitEnabled ? 'enabled' : 'disabled'} on this gateway. ` +
      `Configured ${env.rateLimitAlgorithm} limit: ${env.rateLimitLimit} per ${env.rateLimitWindowMs} ms.`, '/rate-limits', new Date().toISOString());
  }
  if (topic === 'cache') {
    if (snapshot) add('Redis cache measurements', `Gateway-wide recent hit ratio ${value(snapshot.hit, '%')}. ` +
      `Over ${range}, estimated hits ${value(snapshot.cacheHits)} and misses ${value(snapshot.cacheMisses)}. ` +
      `Recent Redis errors ${value(snapshot.redisErrors, ' errors/s')}.`, '/cache', time, ['redis']);
    add('Configured cache policy', `Response caching is ${env.cacheEnabled ? 'enabled' : 'disabled'} on this gateway. ` +
      `Configured TTL ${value(env.cacheTtlSeconds, ' s')}, invalidation ${env.cacheInvalidationEnabled ? 'enabled' : 'disabled'}.`,
    '/cache', new Date().toISOString(), ['redis']);
  }

  if (topic === 'latency') {
    const valid = history?.points?.filter(({ time, p95 }) => Number.isFinite(time) && Number.isFinite(p95)) ?? [];
    const latest = valid.at(-1);
    const earlier = latest && valid.findLast(({ time }) => time <= latest.time - 15 * 60_000);
    if (earlier && latest.time - earlier.time <= 20 * 60_000) {
      const comparison = add('Gateway-wide P95 comparison', `P95 was ${value(earlier.p95, ' ms')} at ${asTime(earlier.time)} and ` +
        `${value(latest.p95, ' ms')} at ${asTime(latest.time)} (${delta(earlier.p95, latest.p95, ' ms')}).`, '/timeseries', latest.time);
      if (latest.p95 > earlier.p95 && impacted.length) hypothesis('Unhealthy dependencies may be contributing to latency. Check per-service traces across the two timestamps before attributing the increase.', comparison, healthId);
      if (latest.p95 > earlier.p95 && !impacted.length) hypothesis('Compare upstream spans, cache activity, and traffic mix across those timestamps to distinguish likely contributors.', comparison);
    } else gaps.push('There were insufficient comparable P95 samples to establish a latency increase.');
  }

  if (log) {
    const rows = (log.events || []).filter(({ service, instance }) => !node || node === service || node === instance || !serviceIds.has(node) && !gatewayIds.has(node));
    if (rows.length) {
      const times = [asTime(rows.at(-1).time), asTime(rows[0].time)].filter(Boolean);
      const span = times.length === 2 ? ` Sample timestamps ${times[0]} to ${times[1]}.` : '';
      const failures = rows.filter(({ status }) => status >= 500 && status <= 599).length;
      const blocked = rows.filter(({ status }) => status === 429);
      const hits = rows.filter(({ cacheHit, status, method }) => cacheHit && method === 'GET' && status >= 200 && status < 300).map(({ duration }) => duration).filter(Number.isFinite);
      const forwarded = rows.filter(({ cacheHit, upstreamAttempted, status, method }) => !cacheHit && upstreamAttempted && method === 'GET' && status >= 200 && status < 300).map(({ duration }) => duration).filter(Number.isFinite);
      const detail = topic === 'cache' ? ` Successful cached GETs with latency: ${hits.length}, P95 ${value(p95(hits), ' ms')}; successful forwarded uncached GETs with latency: ${forwarded.length}, P95 ${value(p95(forwarded), ' ms')}. Cached minus forwarded P95: ${delta(p95(forwarded), p95(hits), ' ms')}.` :
        topic === 'latency' ? ` P95 across measured log durations: ${value(p95(rows.map(({ duration }) => duration)), ' ms')}.` : '';
      const logId = add('Sanitized recent request sample', `${rows.length} logged gateway requests, ${failures} HTTP 5xx and ${blocked.length} HTTP 429.${detail}${span}`,
        '/traffic', log.observedAt, node ? [node] : [], 'log');
      if (topic === 'cache' && hits.length && forwarded.length) hypothesis('The two groups may differ in endpoint, workload, or upstream behavior. Compare like-for-like requests before attributing the difference to Redis.', logId);
      if (topic === 'limits' && blocked.length) {
        const { quota, upstream, checked } = await rateLimitTraces(blocked, readers.trace ?? trace, signal);
        const unknown = blocked.length - quota - upstream;
        if (quota || upstream) {
          add('HTTP 429 responses explained by request traces', `Of ${blocked.length} logged HTTP 429 responses, gateway quota rejections: ${quota}; ` +
            `upstream HTTP 429 responses: ${upstream}; unattributed: ${unknown}. Trace lookups: ${checked}.${span}`,
          '/traffic', log.observedAt, node ? [node] : [], 'log');
        }
        if (unknown) gaps.push(`The available request traces did not establish a cause for ${unknown} of the sampled HTTP 429 responses.`);
        if (unknown && snapshot?.blockedCount > 0) hypothesis('Quota enforcement may explain some unattributed HTTP 429 responses. Correlate those requests with individual rate-limit events.', logId, rateId);
      }
      if (topic === 'errors' && failures && impacted.length) hypothesis('Service degradation may contribute to observed errors. Correlate request traces with health transitions to establish the cause.', logId, healthId);
    } else gaps.push('No sanitized log samples matched this context.');
  } else if (['latency', 'cache', 'limits', 'errors'].includes(topic)) gaps.push('Sanitized request history was unavailable.');

  if (topic === 'tests') {
    const completed = (Array.isArray(runs) ? runs : []).filter((run) => run.state === 'completed' && run.result && asTime(run.finishedAt))
      .sort((a, b) => b.finishedAt - a.finishedAt).slice(0, 2);
    if (completed.length < 2) gaps.push('Two completed load tests for this monitoring account were unavailable. Repository benchmarks are historical references.');
    for (const run of completed) {
      const config = run.config;
      add('Completed personal load test', `Run settings: ${value(config?.vus, ' VUs')}, duration ${value(config?.duration, ' s')}, ` +
        `ramp-up ${value(config?.ramp, ' s')}, rate cap ${value(config?.maxRps, ' req/s')}. ${reportText(run.result)}`,
      '/traffic-lab?view=tests', run.finishedAt, [], 'benchmark');
    }
    if (completed.length === 2) {
      const [after, before] = completed;
      add('Latest run minus previous run', `Throughput ${delta(before.result.rps, after.result.rps, ' req/s')}; ` +
        `P95 ${delta(before.result.latency?.p95, after.result.latency?.p95, ' ms')}; ` +
        `error rate ${delta(before.result.errorRate, after.result.errorRate, ' percentage points')}.`, '/traffic-lab?view=tests', after.finishedAt, [], 'benchmark');
      if (['route', 'vus', 'duration', 'ramp', 'intervalMs', 'maxRps'].some((key) => after.config?.[key] !== before.config?.[key])) {
        gaps.push('Run settings changed between these tests. The comparison describes results for the two recorded workloads.');
      }
    }
  }
  return { evidence, hypotheses, gaps };
}

module.exports = { observe, topicFor, nodeIds, nodeInQuestion };
