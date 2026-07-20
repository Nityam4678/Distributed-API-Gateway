const express = require('express');
const healthController = require('./health.controller');

const router = express.Router();

router.get('/', healthController.getHealth);
router.get('/ready', healthController.getHealth);

module.exports = router;