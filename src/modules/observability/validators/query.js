const { query, validationResult } = require('express-validator');
const { buildErrorResponse } = require('../../../common/http/api-response');

const windows = { '1h': { seconds: 3600, step: 15 }, '6h': { seconds: 21600, step: 60 }, '24h': { seconds: 86400, step: 300 } };

function validateQuery(allowed) {
  return [
    ...(allowed.includes('range') ? [query('range').optional().isString().isIn(Object.keys(windows))] : []),
    ...(allowed.includes('limit') ? [query('limit').optional().isString().isInt({ min: 1, max: 100 })] : []),
    (req, res, next) => {
      if (!validationResult(req).isEmpty() || Object.keys(req.query).some((key) => !allowed.includes(key))) {
        return res.status(400).json(buildErrorResponse({
          statusCode: 400, message: 'Invalid observability query parameters', requestId: req.requestId
        }));
      }
      return next();
    }
  ];
}

module.exports = { validateQuery, windows };
