const AppError = require('../../../common/errors/app-error');
const { buildSuccessResponse } = require('../../../common/http/api-response');
const { listLogs, getLogById } = require('../services/log.service');
const { normalizedRecord } = require('../../observability/services/records');

function redactRecord(row) {
  const record = normalizedRecord(row);
  return { ...record, _id: record.id, timestamp: record.time, latencyMs: record.duration,
    responseTimeMs: record.duration, type: row.type === 'request' ? 'request' : 'application',
    url: record.route, observedRoute: record.route, message: [record.method, record.route].filter(Boolean).join(' '),
    cacheHit: record.cacheStatus === 'hit', upstreamAttempted: row.upstreamAttempted === true };
}

async function getLogs(req, res, next) {
  try {
    const result = await listLogs(req.query);

    res.status(200).json(buildSuccessResponse({
      data: { ...result, items: result.items.map(redactRecord) },
      message: 'Logs retrieved successfully',
      requestId: req.requestId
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
      data: redactRecord(log),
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
