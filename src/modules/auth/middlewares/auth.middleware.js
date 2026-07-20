const AppError = require('../../../common/errors/app-error');
const { verifyAccessToken } = require('../../../common/security/jwt');
const User = require('../models/user.model');

async function authenticateAccessToken(req, res, next) {
  try {
    const header = req.get('authorization');

    if (!header || !header.startsWith('Bearer ')) {
      return next(new AppError('Authorization token is required', 401));
    }

    const token = header.slice(7).trim();
    const decoded = verifyAccessToken(token);
    const user = await User.findById(decoded.sub);

    if (!user || !user.isActive) {
      return next(new AppError('User not authorized', 401));
    }

    req.auth = {
      userId: user._id.toString(),
      role: user.role,
      email: user.email
    };
    req.user = user;

    return next();
  } catch (error) {
    return next(new AppError('Invalid or expired access token', 401));
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.auth || !allowedRoles.includes(req.auth.role)) {
      return next(new AppError('Forbidden', 403));
    }

    return next();
  };
}

module.exports = {
  authenticateAccessToken,
  requireRole
};