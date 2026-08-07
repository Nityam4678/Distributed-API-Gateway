const env = require('../../config/env');

// This array stores metadata about every microservice.
const services = [
  {
    name: 'auth',
    prefix: '/auth',
    target: env.authServiceUrl,
    requiresAuth: false, //require JWT authentication.
    rateLimited: false
  },
  {
    name: 'users',
    prefix: '/users',
    target: env.userServiceUrl,
    requiresAuth: true,
    rateLimited: true
  },
  {
    name: 'catalog',
    prefix: '/catalog',
    target: env.catalogServiceUrl, 
    requiresAuth: false,
    rateLimited: true
  },
  {
    name: 'orders',
    prefix: '/orders',
    target: env.orderServiceUrl,
    requiresAuth: true,
    rateLimited: true
  },
  {
    name: 'payments',
    prefix: '/payments',
    target: env.paymentServiceUrl,
    requiresAuth: true,
    rateLimited: true
  }
];

function getRegisteredServices() {
  return services.filter((service) => service.target);
}

module.exports = {
  getRegisteredServices
};