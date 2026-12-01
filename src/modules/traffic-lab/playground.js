const { performance } = require('node:perf_hooks');
const { safeId, validatePlayground } = require('./config');
const AppError = require('../../common/errors/app-error');

const allowedHeaders = ['content-type', 'content-length', 'cache-control', 'etag', 'date', 'retry-after',
  'x-request-id', 'x-cache', 'x-cache-ttl-remaining', 'x-ratelimit-limit', 'x-ratelimit-remaining', 'x-nexus-gateway'];
const previewLimit = 16 * 1024;

async function preview(response) {
  if (!response.body) return { body: '', truncated: false };
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return { body: Buffer.concat(chunks).toString('utf8'), truncated: false };
      chunks.push(Buffer.from(value.subarray(0, previewLimit - bytes)));
      bytes += value.length;
      if (bytes > previewLimit) return { body: Buffer.concat(chunks).toString('utf8'), truncated: true };
    }
  } finally { void reader.cancel().catch(() => {}); }
}

async function runPlayground(input, sender = fetch) {
  const { url, method, body, token } = validatePlayground(input);
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body) headers['Content-Type'] = 'application/json';
  const start = performance.now();
  try {
    const response = await sender(url, { method, headers, body: body && JSON.stringify(body), redirect: 'manual', signal: AbortSignal.timeout(5000) });
    const result = await preview(response);
    const requestId = response.headers.get('x-request-id');
    const traceId = response.headers.get('x-nexus-trace-id');
    return { ...result, status: response.status, latencyMs: performance.now() - start,
      requestId: safeId.test(requestId || '') ? requestId : null,
      traceId: safeId.test(traceId || '') ? traceId : null,
      headers: Object.fromEntries(allowedHeaders.filter((name) => response.headers.has(name) &&
        (name !== 'x-request-id' || safeId.test(requestId || ''))).map((name) => [name, response.headers.get(name)])) };
  } catch {
    throw new AppError('The approved test gateway did not respond', 502);
  }
}

module.exports = { runPlayground };
