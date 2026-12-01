const { verifyAccessToken } = require('../../common/security/jwt');
const { authenticateMonitoringToken } = require('../auth/middlewares/auth.middleware');
const User = require('../auth/models/user.model');
const { hasMonitoringSecret } = require('../observability/utilities/auth');

async function authorizeSocket(token) {
  if (!hasMonitoringSecret()) return { error: 'unavailable' };
  if (typeof token !== 'string' || token.length > 4096) return { error: 'forbidden' };
  let claims;
  try {
    claims = verifyAccessToken(token);
    if (!Number.isSafeInteger(claims.exp) || claims.type === 'refresh') return { error: 'forbidden' };
  } catch {
    return { error: 'forbidden' };
  }

  const req = { get: (field) => field === 'authorization' ? 'Bearer ' + token : undefined };
  return new Promise((resolve) => {
    void authenticateMonitoringToken(req, null, (error) => {
      if (error?.statusCode >= 500) resolve({ error: 'unavailable' });
      else if (error || req.auth?.role !== 'admin') resolve({ error: 'forbidden' });
      else resolve({ id: req.auth.userId, expiresAt: claims.exp * 1000 });
    });
  });
}

async function stillAuthorized(id) {
  const user = await User.findById(id).select('role isActive').maxTimeMS(2000).lean();
  return user?.isActive === true && user.role === 'admin';
}

function allowedOrigins(config) {
  return new Set(config.split(',').map((value) => value.trim()).filter((value) => {
    try {
      const url = new URL(value);
      return ['http:', 'https:'].includes(url.protocol) && url.origin === value;
    } catch {
      return false;
    }
  }));
}

module.exports = { authorizeSocket, stillAuthorized, allowedOrigins };
