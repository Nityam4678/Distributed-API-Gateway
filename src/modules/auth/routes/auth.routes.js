const express = require('express');
const authController = require('../controllers/auth.controller');
const { authenticateAccessToken } = require('../middlewares/auth.middleware');
const validateRequest = require('../../../common/middleware/validate-request');
const {
  registerValidator,
  loginValidator,
  refreshValidator
} = require('../validators/auth.validator');

const router = express.Router();

router.post('/register', registerValidator, validateRequest, authController.register);
router.post('/login', loginValidator, validateRequest, authController.login);
router.post('/refresh', refreshValidator, validateRequest, authController.refreshToken);
router.post('/logout', refreshValidator, validateRequest, authController.logout);
router.get('/me', authenticateAccessToken, authController.me);

module.exports = router;