const express = require('express');
const env = require('../../config/env');
const { getRegisteredServices } = require('../config/service-registry');
const validateGatewayJwt = require('../middleware/jwt-validation.middleware');
const createRateLimiter = require('../middleware/rate-limiter.middleware');
const createCacheMiddleware = require('../middleware/cache.middleware');
const createGatewayProxy = require('../middleware/proxy.middleware');
const { enabled: labEnabled } = require('../../modules/traffic-lab/config');


// Not require to write it manually
// router.use(
//     "/users",
//     validateGatewayJwt,
//     rateLimiter,
//     cacheMiddleware,
//     proxyMiddleware
// );

function buildGatewayRouter() { 
  const router = express.Router();

  getRegisteredServices().forEach((service) => {
    const pipeline = [];

    if (service.requiresAuth) {
      pipeline.push(validateGatewayJwt);
    }
    if (labEnabled && service.name === 'catalog') {
      router.post(service.prefix + '/lab-echo', validateGatewayJwt);
    }

    if (service.rateLimited) {
      pipeline.push(createRateLimiter({ serviceName: service.name }));
    }

    pipeline.push(createCacheMiddleware(service));
    pipeline.push(createGatewayProxy(service));

    router.use(service.prefix, ...pipeline);
  });

  return router;
}

function registerGatewayRoutes(app) {
  app.use(env.apiPrefix, buildGatewayRouter());
}

module.exports = registerGatewayRoutes;
