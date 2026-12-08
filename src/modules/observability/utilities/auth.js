const env = require('../../../config/env');

function hasMonitoringSecret() {
  return env.jwtSecret.trim().length >= 32;
}

module.exports = { hasMonitoringSecret };
