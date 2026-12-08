const { randomBytes } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { createServer } = require('node:http');
const { performance } = require('node:perf_hooks');
const { request } = require('../test/support/http.cjs');

const mode = process.argv[2];
Object.assign(process.env, { NODE_ENV: 'test', INSTANCE_NAME: 'gateway', JWT_SECRET: randomBytes(32).toString('hex'),
  OBSERVABILITY_PROFILE: 'local', TELEMETRY_ENABLED: String(mode === 'on'), TELEMETRY_SAMPLE_RATE: '1',
  CACHE_ENABLED: 'false', RATE_LIMIT_ENABLED: 'false' });
const logger = require.resolve('../src/config/logger');
require.cache[logger] = { exports: { info() {}, warn() {}, error() {} } };
let published = 0;
const redis = require.resolve('../src/modules/telemetry/redis');
require.cache[redis] = { exports: { createTelemetryConnection: () => ({
  isReady: true, isOpen: true, async publish(_channel, encoded) { published += JSON.parse(encoded).length; return 1; },
  async disconnect() { this.isReady = false; this.isOpen = false; }
}) } };
const { markStage, event, proxyResponse } = require('../src/modules/telemetry/request');
const upstream = require.resolve('../src/gateway/middleware/proxy.middleware');
require.cache[upstream] = { exports: (service) => (req, res) => {
  markStage(req, 'proxy');
  event(req, 'proxy.started', 'proxy', { sourceNode: 'gateway', destinationNode: service.name });
  proxyResponse(req, service.name, 200);
  res.json({ data: [{ id: 1 }] });
} };
require('../src/modules/logging/models/log.model').create = async () => {};
const http = createServer(require('../src/app'));
const { startPublisher, stopPublisher } = require('../src/modules/telemetry/publisher');

async function measure(enabled) {
  if (enabled) startPublisher();
  try {
    const times = [];
    const before = published;
    for (let i = 0; i < 250; i++) {
      const start = performance.now();
      const response = await request(http, '/api/v1/catalog');
      if (response.status !== 200) throw new Error(`Unexpected Catalog status ${response.status}`);
      if (i >= 50) times.push(performance.now() - start);
    }
    await new Promise((resolve) => setTimeout(resolve, 45));
    const events = published - before;
    if (Boolean(events) !== enabled) throw new Error('Telemetry mode did not match the generated events');
    times.sort((a, b) => a - b);
    return { p95Ms: times[Math.ceil(times.length * .95) - 1], events };
  } finally {
    await stopPublisher();
  }
}

async function run() {
  if (mode === 'on' || mode === 'off') {
    console.log(JSON.stringify(await measure(mode === 'on')));
    return;
  }
  const modes = { off: [], on: [] };
  for (let round = 0; round < 5; round++) {
    for (const variant of round % 2 ? ['on', 'off'] : ['off', 'on']) {
      modes[variant].push(JSON.parse(execFileSync(process.execPath, [__filename, variant], { encoding: 'utf8', timeout: 20000 })));
    }
  }
  const median = (runs) => runs.map(({ p95Ms }) => p95Ms).sort((a, b) => a - b)[2];
  const offP95Ms = median(modes.off);
  const onP95Ms = median(modes.on);
  console.log(JSON.stringify({ scope: 'Express and Node HTTP parser with in-process upstream, database and Redis substitutes',
    offP95Ms, onP95Ms, deltaMs: onP95Ms - offP95Ms, samplesPerMode: 1000, ...modes }, null, 2));
}

run().catch((error) => { console.error(error.message); process.exitCode = 1; });
