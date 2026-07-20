const { buildSuccessResponse } = require('../../../common/http/api-response');
const { getUsersPerformance, getLogsPerformance } = require('../services/mongo-optimization.service');

async function getUsersIndexPerformance(req, res, next) {
  try {
    const result = await getUsersPerformance();

    return res.status(200).json(buildSuccessResponse({
      data: result,
      message: 'Users index performance retrieved successfully',
      requestId: req.requestId,
      meta: {
        optimization: 'mongo-index-performance',
        collection: 'users'
      }
    }));
  } catch (error) {
    return next(error);
  }
}

async function getLogsIndexPerformance(req, res, next) {
  try {
    const result = await getLogsPerformance();

    return res.status(200).json(buildSuccessResponse({
      data: result,
      message: 'Logs index performance retrieved successfully',
      requestId: req.requestId,
      meta: {
        optimization: 'mongo-index-performance',
        collection: 'logs'
      }
    }));
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getUsersIndexPerformance,
  getLogsIndexPerformance
};