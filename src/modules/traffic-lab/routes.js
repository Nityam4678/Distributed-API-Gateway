const AppError = require('../../common/errors/app-error');
const { buildSuccessResponse } = require('../../common/http/api-response');
const { enabled, key } = require('./config');
const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const root = '/traffic-lab';

function registerTrafficLabRoutes(router, send = fetch) {
  function forward(route) {
    return async (req, res, next) => {
      try {
        if (Object.keys(req.query).length) throw new AppError('Unexpected traffic lab query', 400);
        if (!enabled) {
          if (route === '/config') return res.json(buildSuccessResponse({ data: { enabled: false }, requestId: req.requestId }));
          throw new AppError('Traffic Laboratory is disabled', 403);
        }
        if (key.length < 32) throw new AppError('Traffic Laboratory is unavailable', 503);
        const { id } = req.params;
        if (id && !idPattern.test(id)) throw new AppError('Invalid load-test ID', 400);
        const sendsBody = req.method === 'POST' && !id;
        const body = sendsBody ? JSON.stringify(req.body) : undefined;
        if (body && Buffer.byteLength(body) > 16_384) throw new AppError('Traffic lab request is too large', 413);
        const response = await send(`http://traffic-lab:3200${route.replace(':id', id || '')}`, {
          method: req.method, body, redirect: 'error', signal: AbortSignal.timeout(6500),
          headers: { 'Content-Type': 'application/json', 'X-Nexus-Worker-Key': key, 'X-Nexus-Operator': req.auth.userId }
        });
        const data = await response.json();
        if (!response.ok) {
          const status = response.status;
          if ([400, 404, 409, 413, 429, 502].includes(status)) throw new AppError(data.message, status);
          throw new AppError('Traffic Laboratory is unavailable', 503);
        }
        return res.status(response.status).json(buildSuccessResponse({ data, statusCode: response.status, requestId: req.requestId }));
      } catch (error) {
        return next(error instanceof AppError ? error : new AppError('Traffic Laboratory is unavailable', 503));
      }
    };
  }
  router.get(root + '/config', forward('/config'));
  router.get(root + '/jobs', forward('/jobs'));
  router.get(root + '/jobs/:id', forward('/jobs/:id'));
  router.post(root + '/jobs', forward('/jobs'));
  router.post(root + '/jobs/:id/cancel', forward('/jobs/:id/cancel'));
  router.post(root + '/playground', forward('/playground'));
}

module.exports = { registerTrafficLabRoutes };
