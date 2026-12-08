const jwt = require('jsonwebtoken');
const env = require('../../config/env');

function requireSigningSecret() {
  if (env.jwtSecret.trim().length < 32) throw new Error('JWT_SECRET must contain at least 32 characters');
  return env.jwtSecret;
}

function signAccessToken(payload, options = {}) {
  return jwt.sign(payload, requireSigningSecret(), { expiresIn: env.jwtExpiresIn, ...options, algorithm: 'HS256' });
}

function verifyToken(token) {
  if (typeof token !== 'string' || token.length > 4096) throw new Error('Invalid token');
  const claims = jwt.verify(token, requireSigningSecret(), { algorithms: ['HS256'] });
  if (typeof claims.sub !== 'string' || !claims.sub || !Number.isSafeInteger(claims.exp)) throw new Error('Invalid token claims');
  return claims;
}

function verifyAccessToken(token) {
  const claims = verifyToken(token);
  if (claims.type !== undefined && claims.type !== 'access') throw new Error('Expected access token');
  return claims;
}

function verifyRefreshToken(token) {
  const claims = verifyToken(token);
  if (claims.type !== 'refresh' || !/^[a-f\d]{24}$/i.test(claims.sub) || !/^[a-f\d]{24}$/i.test(claims.jti || '')) {
    throw new Error('Expected refresh token');
  }
  return claims;
}

module.exports = { requireSigningSecret, signAccessToken, verifyAccessToken, verifyRefreshToken };
