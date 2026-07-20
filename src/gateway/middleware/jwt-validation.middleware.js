const AppError = require('../../common/errors/app-error');
const { verifyAccessToken } = require('../../common/security/jwt');

function validateGatewayJwt(req, res, next) {
  try {
    const header = req.get('authorization');

    if (!header || !header.startsWith('Bearer ')) {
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

    return next();
  } catch (error) {
    return next(new AppError('Invalid or expired access token', 401));
  }
}

module.exports = validateGatewayJwt;