const AppError = require('../../common/errors/app-error');

const key = process.env.NEXUS_CHAOS_KEY || '';
const enabled = process.env.NEXUS_CHAOS_LOCAL === 'true' && key.length >= 32;
const mongo = enabled && process.env.NEXUS_CHAOS_MONGO === 'true';
const directory = process.env.NEXUS_CHAOS_DIRECTORY || '/chaos';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const gateways = ['gateway', 'api1', 'api2'];
const scenarios = {
  'gateway-offline': gateways,
  'catalog-offline': ['catalog'],
  'catalog-latency': ['catalog'],
  'redis-disconnect': ['redis'],
  'catalog-errors': ['catalog'],
  'mongo-disconnect': ['mongodb']
};
const scope = 'api1';
const minSeconds = 5;
const maxSeconds = 60;
const delayMs = 1800;
const errorsEvery = 3;

function validScenario(scenario, target) {
  return Object.hasOwn(scenarios, scenario) && scenarios[scenario].includes(target) && (scenario !== 'mongo-disconnect' || mongo);
}

function validate(input) {
  if (!input || Object.getPrototypeOf(input) !== Object.prototype || Object.keys(input).length !== 3 ||
      typeof input.scenario !== 'string' || !validScenario(input.scenario, input.target) ||
      !Number.isInteger(input.seconds) || input.seconds < minSeconds || input.seconds > maxSeconds) {
    throw new AppError('Choose an approved scenario, target, and duration from 5 to 60 seconds', 400);
  }
  return { scenario: input.scenario, target: input.target, seconds: input.seconds };
}

module.exports = { enabled, key, mongo, directory, uuid, gateways, scope, minSeconds, maxSeconds, delayMs, errorsEvery, validScenario, validate };
