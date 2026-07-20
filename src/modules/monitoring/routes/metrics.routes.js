const express = require('express');
const controller = require('../controllers/metrics.controller');

const router = express.Router();

router.get('/', controller.getPrometheusMetrics);

module.exports = router;