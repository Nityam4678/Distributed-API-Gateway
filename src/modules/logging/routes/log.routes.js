const express = require('express');
const { authenticateAccessToken, requireRole } = require('../../auth/middlewares/auth.middleware');
const validateRequest = require('../../../common/middleware/validate-request');
const { query, param } = require('express-validator');
const logController = require('../controllers/log.controller');

const router = express.Router();

const listValidators = [
  query('page').optional().isInt({ min: 1, max: 1000 }).withMessage('page must be between 1 and 1000'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('limit must be between 1 and 100'),
  query('status').optional().isInt({ min: 100, max: 599 }).withMessage('status must be a valid HTTP status code'),
  ...['level', 'type', 'method', 'user', 'ip', 'requestId', 'route', 'service', 'url'].map((key) =>
    query(key).optional().isString().isLength({ min: 1, max: 128 })),
  ...['startDate', 'endDate'].map((key) => query(key).optional().isISO8601({ strict: true }))
];

router.get('/', authenticateAccessToken, requireRole('admin'), listValidators, validateRequest, logController.getLogs);
router.get('/:id', authenticateAccessToken, requireRole('admin'), [param('id').isMongoId().withMessage('id must be a valid MongoDB ObjectId')], validateRequest, logController.getLog);

module.exports = router;
