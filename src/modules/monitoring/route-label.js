const env = require('../../config/env');
const { getRegisteredServices } = require('../../gateway/config/service-registry');

const services = getRegisteredServices().map(({ prefix }) => env.apiPrefix + prefix);
const operators = ['observability', 'health', 'metrics', 'logs', 'optimization'].map((route) => env.apiPrefix + '/' + route);
const legacyOperators = ['/health', '/metrics', '/logs', '/optimization'];
const knownRoutes = [...services, ...operators, ...legacyOperators].map((prefix) => [prefix, prefix.toLowerCase()]);

function matches(path, prefix) {
  return path === prefix || path.startsWith(prefix + '/');
}

function canonicalRoute(requestUrl) {
  const path = String(requestUrl || '').split('?')[0].toLowerCase();
  return knownRoutes.find(([, lower]) => matches(path, lower))?.[0] || 'unmatched';
}

module.exports = { canonicalRoute };
