const express = require('express');
const { authenticateAccessToken, requireRole } = require('../../auth/middlewares/auth.middleware');
const controller = require('../controllers/mongo-optimization.controller');

const router = express.Router();

router.get('/users', authenticateAccessToken, requireRole('admin'), controller.getUsersIndexPerformance);
router.get('/logs', authenticateAccessToken, requireRole('admin'), controller.getLogsIndexPerformance);

module.exports = router;