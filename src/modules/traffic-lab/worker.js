const express = require('express');
const { timingSafeEqual } = require('node:crypto');
const { createJobs, historicalReports } = require('./jobs');
const { runPlayground } = require('./playground');
const { enabled, expanded, key, routes, limits, presets } = require('./config');
const AppError = require('../../common/errors/app-error');

function createWorker(jobs, request = runPlayground) {
  const app = express();
  const expected = Buffer.from(key);
  const reports = historicalReports();
  let inFlight = 0, last = 0;
  app.disable('x-powered-by');
  app.get('/health', (_req, res) => res.sendStatus(enabled ? 200 : 503));
  app.use((req, res, next) => {
    const incoming = Buffer.from(req.get('x-nexus-worker-key') || '');
    const owner = req.get('x-nexus-operator');
    res.set('Cache-Control', 'private, no-store');
    if (expected.length < 32 || incoming.length !== expected.length || !timingSafeEqual(incoming, expected) || !/^[a-f0-9]{24}$/i.test(owner || '')) {
      return res.sendStatus(403);
    }
    req.operator = owner;
    return next();
  });
  app.use(express.json({ limit: '16kb' }));
  app.get('/config', (req, res) => res.json({ enabled: true, expanded, limits, presets, routes, reports }));
  app.get('/jobs', (req, res) => res.json(jobs.list(req.operator)));
  app.post('/jobs', (req, res) => res.status(202).json(jobs.enqueue(req.operator, req.body)));
  app.get('/jobs/:id', (req, res) => res.json(jobs.get(req.operator, req.params.id)));
  app.post('/jobs/:id/cancel', (req, res) => res.json(jobs.cancel(req.operator, req.params.id)));
  app.post('/playground', async (req, res, next) => {
    if (inFlight >= 2 || Date.now() - last < 250) return next(new AppError('Playground is busy. Wait before sending another request.', 429));
    last = Date.now();
    inFlight++;
    try { res.json(await request(req.body)); } catch (error) { next(error); } finally { inFlight--; }
  });
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error instanceof AppError ? error.statusCode : error.status === 413 ? 413 : error.status === 400 ? 400 : 500;
    return res.status(status).json({ message: error instanceof AppError ? error.message
      : status < 500 ? 'Invalid traffic lab request' : 'Traffic lab worker failed' });
  });
  return app;
}

function start() {
  if (!enabled || key.length < 32 || !routes.some((route) => route.load)) throw new Error('Traffic lab requires an enabled local environment, a worker key, and the Catalog route');
  const jobs = createJobs(process.env.TRAFFIC_LAB_RESULTS_DIR || '/results');
  const server = createWorker(jobs).listen(3200, '0.0.0.0');
  async function stop() {
    server.close();
    await jobs.stop();
    process.exit(0);
  }
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

if (require.main === module) start();
module.exports = { createWorker };
