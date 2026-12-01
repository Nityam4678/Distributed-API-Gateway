const AppError = require('../../common/errors/app-error');
const { verifyAccessToken } = require('../../common/security/jwt');
const { event, markStage } = require('../../modules/telemetry/request');

function validateGatewayJwt(req, res, next) {
  markStage(req, 'auth');
  try {
    const header = req.get('authorization');

    if (!header || !header.startsWith('Bearer ')) {
      event(req, 'auth.failed', 'auth', { statusCode: 401 });
      return next(new AppError('Authorization token is required', 401));
    }

    const token = header.slice(7).trim();
    const decoded = verifyAccessToken(token);

    req.gatewayAuth = {
      subject: decoded.sub,
      role: decoded.role,
      email: decoded.email,
      token
    };

    event(req, 'auth.success', 'auth');
    return next();
  } catch (error) {
    event(req, 'auth.failed', 'auth', { statusCode: 401 });
    return next(new AppError('Invalid or expired access token', 401));
  }
}

module.exports = validateGatewayJwt;