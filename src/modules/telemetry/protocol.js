const env = require('../../config/env');
const { getRegisteredServices } = require('../../gateway/config/service-registry');
const { gatewayTargets, nodes } = require('../observability/utilities/deployment');

const services = new Map(getRegisteredServices().map(({ name, prefix }) => [name, env.apiPrefix + prefix]));
const servicesByRoute = new Map([...services].map(([name, route]) => [route, name]));
const gateways = new Set(gatewayTargets.map(({ id }) => id));
const nodeIds = new Set(nodes.map(({ id }) => id));
const methods = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'CONNECT', 'TRACE', 'OTHER']);
const types = new Set([
  'request.received', 'auth.success', 'auth.failed', 'rate_limit.allowed', 'rate_limit.blocked',
  'cache.hit', 'cache.miss', 'cache.error', 'proxy.started', 'proxy.completed', 'proxy.failed',
  'request.completed', 'request.aborted', 'service.status_changed'
]);
const stages = new Set(['gateway', 'auth', 'rate_limit', 'cache', 'proxy']);
const statuses = new Set(['healthy', 'degraded', 'offline', 'undeployed', 'unknown']);
const uuid = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const channel = 'nexus:telemetry:v1';
const path = '/telemetry/socket.io/';
const batchSize = 64;
const maxPayload = 65536;

function validUuid(value) {
  return typeof value === 'string' && value.length === 36 && uuid.test(value);
}

// Rebuild the payload from safe fields before forwarding data from Redis.
function sanitizeEvent(value) {
  if (!value || value.version !== 1 || !validUuid(value.eventId) || !types.has(value.type) ||
      !Number.isSafeInteger(value.timestamp) || value.timestamp < 0 || value.timestamp > 8.64e15) return null;
  const { eventId, timestamp, type } = value;
  if (type === 'service.status_changed') {
    if (!nodeIds.has(value.destinationNode) || !statuses.has(value.previousStatus) || !statuses.has(value.status) ||
        value.previousStatus === value.status) return null;
    return {
      version: 1, eventId, timestamp, type, destinationNode: value.destinationNode,
      service: services.has(value.destinationNode) ? value.destinationNode : null,
      previousStatus: value.previousStatus, status: value.status
    };
  }

  const { requestId, sequence, gatewayInstance, service, method, route, stage } = value;
  if (!validUuid(requestId) || !Number.isSafeInteger(sequence) || sequence < 1 ||
      !gateways.has(gatewayInstance) || !services.has(service) || services.get(service) !== route ||
      !methods.has(method) || !stages.has(stage)) return null;

  const { statusCode, durationMs, sourceNode, destinationNode } = value;
  const validNode = (id) => id === null || id === gatewayInstance || id === service || id === 'redis';
  if (!validNode(sourceNode) || !validNode(destinationNode)) return null;
  const stagePrefix = type.split('.')[0];
  if (stagePrefix !== 'request' && stagePrefix !== stage) return null;
  if (type === 'request.received' && (sourceNode !== null || destinationNode !== gatewayInstance)) return null;
  if (type === 'proxy.started' && (sourceNode !== gatewayInstance || destinationNode !== service)) return null;
  if (type === 'proxy.completed' && (sourceNode !== service || destinationNode !== gatewayInstance)) return null;
  if (type === 'proxy.failed' && !(
    sourceNode === service && destinationNode === gatewayInstance ||
    sourceNode === gatewayInstance && destinationNode === null
  )) return null;
  if ((type === 'cache.hit' || type === 'cache.miss') &&
      (sourceNode !== 'redis' || destinationNode !== gatewayInstance)) return null;
  return {
    version: 1, eventId, timestamp, type, requestId, sequence, gatewayInstance, service, method, route, stage,
    sourceNode, destinationNode,
    statusCode: Number.isInteger(statusCode) && statusCode >= 100 && statusCode <= 599 ? statusCode : null,
    durationMs: Number.isFinite(durationMs) && durationMs >= 0 ? durationMs : null,
    ...(Number.isFinite(value.stageStartedMs) && Number.isFinite(durationMs) && value.stageStartedMs >= 0 &&
      value.stageStartedMs <= durationMs ? { stageStartedMs: value.stageStartedMs } : {})
  };
}

function serviceFilter(data) {
  if (!data || Object.keys(data).length !== 1 || !Array.isArray(data.services) ||
      data.services.length > 8 || !data.services.every((service) => services.has(service))) return null;
  return new Set(data.services);
}

module.exports = { services, servicesByRoute, methods, channel, path, batchSize, maxPayload, sanitizeEvent, serviceFilter };
