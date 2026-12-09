const env = require('../config/env');
const { buildSuccessResponse } = require('../common/http/api-response');

// Redis stores the upstream data only. Correlation and deployment metadata
// belong to the request currently being served, including on cache hits.
function gatewayResponse(service, data, statusCode, requestId) {
  if (!env.gatewayResponseFormat) return data;
  const response = buildSuccessResponse({
    data, statusCode, requestId, message: `${service.name} service response`,
    meta: {
      service: service.name, upstreamStatusCode: statusCode,
      ...(env.nodeEnv !== 'production' && { target: service.target })
    }
  });
  return { ...response, success: statusCode < 400 };
}

module.exports = { gatewayResponse };
