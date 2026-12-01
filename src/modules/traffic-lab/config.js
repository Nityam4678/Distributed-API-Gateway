const env = require('../../config/env');
const { getRegisteredServices } = require('../../gateway/config/service-registry');
const AppError = require('../../common/errors/app-error');

const enabled = process.env.TRAFFIC_LAB_ENABLED === 'true' && process.env.TRAFFIC_LAB_LOCAL_ENV === 'true';
const expanded = enabled && process.env.TRAFFIC_LAB_LARGE_TESTS === 'true';
const key = process.env.TRAFFIC_LAB_KEY || '';
const catalog = getRegisteredServices().find((service) => service.name === 'catalog');
const catalogPath = catalog ? env.apiPrefix + catalog.prefix : null;
const echoPath = catalogPath && `${catalogPath}/lab-echo`;
const targetOrigin = 'http://nginx';
const presets = [10, 100, 500, 1000, 5000];
const limits = { vus: expanded ? 5000 : 100, duration: 60, intervalMs: 25, maxRps: expanded ? 300 : 100 };
const safeId = /^(?:[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i;

const routes = catalog ? [
  { id: 'catalog', path: catalogPath, methods: ['GET'], query: { page: 100, limit: 100 }, load: true, auth: false },
  { id: 'echo', path: echoPath, methods: ['POST'], query: {}, load: false, auth: true }
] : [];

function bad(message) { throw new AppError(message, 400); }
function fields(value, allowed) {
  if (!value || Object.getPrototypeOf(value) !== Object.prototype || Object.keys(value).some((name) => !allowed.includes(name))) {
    bad('Unsupported traffic lab input');
  }
  return value;
}

function validatePlayground(input) {
  const { route: id, method, query = {}, body, token } = fields(input, ['route', 'method', 'query', 'body', 'token']);
  const route = routes.find((item) => item.id === id && item.methods.includes(method));
  if (!route) bad('Select an approved method and route');
  const url = new URL(route.path, targetOrigin);
  for (const [name, value] of Object.entries(fields(query, Object.keys(route.query)))) {
    if (typeof value !== 'string' || !/^[1-9]\d{0,2}$/.test(value) || Number(value) > route.query[name]) bad('Invalid query parameter: ' + name);
    url.searchParams.set(name, value);
  }
  if (token !== undefined && (typeof token !== 'string' || token.length > 4096 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token))) bad('Enter a valid bearer token format');
  if (token !== undefined && !route.auth) bad('This route does not use a bearer token');
  if (route.auth) {
    fields(body, ['message']);
    if (typeof body.message !== 'string' || body.message.length < 1 || body.message.length > 240 || /[\x00-\x1f\x7f]/.test(body.message)) {
      bad('JSON must contain a message of 1 to 240 characters');
    }
  } else if (body !== undefined) bad('This route does not accept a request body');
  return { url, method, body, token };
}

function validateJob(input) {
  fields(input, ['route', 'vus', 'duration', 'ramp', 'intervalMs', 'maxRps']);
  const { route, vus, duration, ramp, intervalMs, maxRps } = input;
  if (!routes.some((item) => item.load && item.id === route)) bad('Select an approved load-test route');
  for (const [label, value, min, max] of [
    ['Virtual users', vus, 1, limits.vus], ['Duration', duration, 5, limits.duration],
    ['Ramp-up', ramp, 0, duration - 1], ['Request interval', intervalMs, limits.intervalMs, 10_000],
    ['Maximum request rate', maxRps, 1, limits.maxRps]
  ]) {
    if (!Number.isInteger(value) || value < min || value > max) bad(`${label} must be an integer between ${min} and ${max}`);
  }
  return { route, vus, duration, ramp, intervalMs, maxRps };
}

module.exports = { enabled, expanded, key, routes, catalogPath, echoPath, targetOrigin, safeId, presets, limits, validatePlayground, validateJob };
