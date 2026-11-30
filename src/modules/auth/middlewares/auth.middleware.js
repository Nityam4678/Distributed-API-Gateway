const AppError = require('../../../common/errors/app-error');
const { verifyAccessToken } = require('../../../common/security/jwt');
const User = require('../models/user.model');

async function authenticate(req, next, monitoring) {
  const header = req.get('authorization');
  if (!header || !header.startsWith('Bearer ')) {
    return next(new AppError('Authorization token is required', 401));
  }

  let decoded;
  try {
    decoded = verifyAccessToken(header.slice(7).trim());
  } catch {
    return next(new AppError('Invalid or expired access token', 401));
  }
  if (monitoring && (decoded.type === 'refresh' || !/^[a-f\d]{24}$/i.test(decoded.sub || ''))) {
    return next(new AppError('An access token is required', 401));
  }

  try {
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
  } catch {
    return next(monitoring
      ? new AppError('Monitoring authorization is unavailable', 503)
      : new AppError('Invalid or expired access token', 401));
  }

  return next();
}

function authenticateAccessToken(req, res, next) {
  return authenticate(req, next, false);
}

function authenticateMonitoringToken(req, res, next) {
  return authenticate(req, next, true);
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.auth || !allowedRoles.includes(req.auth.role)) {
      return next(new AppError('Forbidden', 403));
    }

    return next();
  };
}

module.exports = { authenticateAccessToken, authenticateMonitoringToken, requireRole };
