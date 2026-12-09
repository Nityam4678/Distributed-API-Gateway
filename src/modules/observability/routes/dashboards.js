const AppError = require('../../../common/errors/app-error');
const { buildSuccessResponse } = require('../../../common/http/api-response');
const { records, trace, safeId, mongoId, levels, cacheStates, services, storageIds, sortFields } = require('../services/records');
const { methods } = require('../../telemetry/protocol');
const { redisTtl, database, compare } = require('../services/inspection');
const { windows } = require('../validators/query');

const checks = {
  q: (value) => value.length <= 80,
  requestId: (value) => safeId.test(value),
  service: (value) => services.has(value),
  instance: (value) => storageIds.has(value),
  method: (value) => methods.has(value),
  status: (value) => /^[1-5](?:xx|\d\d)$/.test(value),
  level: (value) => levels.has(value),
  cache: (value) => cacheStates.has(value),
  sort: (value) => Object.hasOwn(sortFields, value),
  order: (value) => value === 'asc' || value === 'desc',
  range: (value) => Object.hasOwn(windows, value),
  page: (value) => /^(?:[1-9]\d?|100)$/.test(value),
  limit: (value) => /^(?:10|20|50)$/.test(value)
};

function read(load, validators = {}) {
  return async (req, res, next) => {
    try {
      for (const [key, value] of Object.entries(req.query)) {
        if (!Object.hasOwn(validators, key) || typeof value !== 'string' || !validators[key](value)) {
          throw new AppError('Invalid dashboard query', 400);
        }
      }
      const data = await load(req);
      res.json(buildSuccessResponse({ data, requestId: req.requestId }));
    } catch (error) {
      next(error);
    }
  };
}

function registerDashboardRoutes(router) {
  router.get('/requests', read((req) => records(req.query, true), checks));
  router.get('/logs', read((req) => records(req.query, false), checks));
  router.get('/requests/:id/trace', read((req) => {
    if (!mongoId.test(req.params.id)) throw new AppError('Invalid record ID', 400);
    return trace(req.params.id);
  }));
  // These snapshots are shared. Never use the Express request (including its
  // credentials and socket) as a cache key.
  router.get('/cache/ttl', read(() => redisTtl()));
  router.get('/database', read(() => database()));
  router.get('/database/compare', read((req) => compare(req.query.collection || 'logs'), {
    collection: (value) => value === 'logs' || value === 'users'
  }));
}

module.exports = { registerDashboardRoutes };
