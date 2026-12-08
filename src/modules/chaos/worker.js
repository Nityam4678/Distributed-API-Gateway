const express = require('express');
const { timingSafeEqual } = require('node:crypto');
const AppError = require('../../common/errors/app-error');
const { enabled, directory, key, mongo, scenarios, scope, minSeconds, maxSeconds, delayMs, errorsEvery } = require('./config');
const { createExperiments } = require('./experiments');

function createWorker(experiments) {
  const app = express();
  const secret = Buffer.from(key);
  app.disable('x-powered-by');
  app.get('/health', (_req, res) => res.sendStatus(enabled ? 200 : 503));
  app.use((req, res, next) => {
    const candidate = Buffer.from(req.get('x-nexus-chaos-key') || '');
    const actor = req.get('x-nexus-actor');
    res.set('Cache-Control', 'private, no-store');
    if (!enabled || candidate.length !== secret.length || !timingSafeEqual(candidate, secret) || !/^[0-9a-f]{24}$/i.test(actor || '')) {
      return res.sendStatus(403);
    }
    req.actor = actor;
    return next();
  });
  app.use(express.json({ limit: '2kb' }));
  app.get('/config', (_req, res) => res.json({ enabled, mongo, scope, minSeconds, maxSeconds, delayMs, errorsEvery,
    scenarios: Object.fromEntries(Object.entries(scenarios).filter(([id]) => mongo || id !== 'mongo-disconnect')) }));
  app.get('/experiments', (req, res) => res.json(experiments.list(req.actor)));
  app.post('/experiments', (req, res) => res.status(202).json({ ...experiments.start(req.actor, req.body), canCancel: true }));
  app.post('/experiments/:id/cancel', (req, res) => res.json(experiments.cancel(req.actor, req.params.id)));
  app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error instanceof AppError ? error.statusCode : error.status === 413 ? 413 : error.status === 400 ? 400 : 500;
    return res.status(status).json({ message: error instanceof AppError ? error.message : 'Experiment request failed' });
  });
  return app;
}

if (require.main === module) {
  if (!enabled) throw new Error('The chaos coordinator requires explicit local opt-in and a private key');
  const experiments = createExperiments(directory);
  const server = createWorker(experiments).listen(3300, '0.0.0.0');
  async function stop() {
    server.close();
    await experiments.stop();
    process.exit(0);
  }
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}

module.exports = { createWorker };
