const AppError = require('../../../common/errors/app-error');
const { buildSuccessResponse } = require('../../../common/http/api-response');
const { listLogs, getLogById } = require('../services/log.service');

async function getLogs(req, res, next) {
  try {
    const result = await listLogs(req.query);

    res.status(200).json(buildSuccessResponse({
      data: result,
      message: 'Logs retrieved successfully',
      requestId: req.requestId,
      meta: {
        filters: req.query
      }
    }));
  } catch (error) {
    next(error);
  }
}

async function getLog(req, res, next) {
  try {
    const log = await getLogById(req.params.id);

    if (!log) {
      return next(new AppError('Log not found', 404));
    }

    return res.status(200).json(buildSuccessResponse({
      data: log,
      message: 'Log retrieved successfully',
      requestId: req.requestId
    }));
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getLogs,
  getLog
};