const AppError = require('../../common/errors/app-error');
const { buildSuccessResponse } = require('../../common/http/api-response');
const { enabled, key, uuid, validate } = require('./config');

function registerChaosRoutes(router, send = fetch) {
  function forward(route) {
    return async (req, res, next) => {
      try {
        if (Object.keys(req.query).length) throw new AppError('Unexpected chaos laboratory query', 400);
        if (!enabled) {
          if (route === '/config') return res.json(buildSuccessResponse({ data: { enabled: false }, requestId: req.requestId }));
          throw new AppError('Controlled experiments are disabled', 403);
        }
        const { id } = req.params;
        if (id && !uuid.test(id)) throw new AppError('Invalid experiment ID', 400);
        const body = req.method === 'POST' && !id ? JSON.stringify(validate(req.body)) : undefined;
        const response = await send(`http://chaos-lab:3300${route.replace(':id', id || '')}`, {
          method: req.method, body, redirect: 'error', signal: AbortSignal.timeout(3500),
          headers: { 'Content-Type': 'application/json', 'X-Nexus-Chaos-Key': key, 'X-Nexus-Actor': req.auth.userId }
        });
        const data = await response.json();
        if (!response.ok) throw new AppError([400, 404, 409].includes(response.status) ? data.message : 'Experiment coordinator unavailable',
          [400, 404, 409].includes(response.status) ? response.status : 503);
        return res.status(response.status).json(buildSuccessResponse({ data, statusCode: response.status, requestId: req.requestId }));
      } catch (error) {
        next(error instanceof AppError ? error : new AppError('Experiment coordinator unavailable', 503));
      }
    };
  }
  router.get('/chaos/config', forward('/config'));
  router.get('/chaos/experiments', forward('/experiments'));
  router.post('/chaos/experiments', forward('/experiments'));
  router.post('/chaos/experiments/:id/cancel', forward('/experiments/:id/cancel'));
}

module.exports = { registerChaosRoutes };
