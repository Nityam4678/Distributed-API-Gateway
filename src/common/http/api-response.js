function buildSuccessResponse({ data = null, message = 'OK', statusCode = 200, requestId = null, meta = {} } = {}) {
  return {
    success: true,
    message,
    statusCode,
    requestId,
    data,
    meta
  };
}

function buildErrorResponse({ message, statusCode = 500, requestId = null, details = null, stack = null } = {}) {
  return {
    success: false,
    message,
    statusCode,
    requestId,
    details,
    stack
  };
}

module.exports = {
  buildSuccessResponse,
  buildErrorResponse
};