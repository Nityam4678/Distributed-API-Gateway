const { buildHealthPayload } = require('./health.service');
const { buildSuccessResponse } = require('../../common/http/api-response');

async function getHealth(req, res, next) {
  try {
    const payload = await buildHealthPayload();
    const statusCode = payload.status === 'ok' ? 200 : 503;

    res.status(statusCode).json(buildSuccessResponse({
      data: payload,
      message: 'Gateway health check complete',
      statusCode,
      requestId: req.requestId,
      meta: {
        endpoint: req.originalUrl
      }
    }));
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getHealth
};