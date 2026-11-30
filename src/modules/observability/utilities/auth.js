const env = require('../../../config/env');

function hasMonitoringSecret() {
  return env.jwtSecret.length >= 32 &&
    !['change-me-in-production', 'dev-only-jwt-secret'].includes(env.jwtSecret);
}

module.exports = { hasMonitoringSecret };
