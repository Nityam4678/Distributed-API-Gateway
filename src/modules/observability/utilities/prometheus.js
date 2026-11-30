const { prometheusUrl, url } = require('./deployment');

class PrometheusUnavailable extends Error {
  constructor() {
    super('Prometheus could not return metrics');
  }
}

async function queryPrometheus(expression, range) {
  try {
    if (!url(prometheusUrl)) throw new Error('Invalid Prometheus base URL');
    const address = new URL(prometheusUrl.replace(/\/$/, '') + '/api/v1/' + (range ? 'query_range' : 'query'));
    const body = new URLSearchParams({ query: expression, timeout: '1500ms' });
    if (range) {
      for (const [key, value] of Object.entries(range)) body.set(key, value);
    }
    const response = await fetch(address, {
      method: 'POST',
      body,
      signal: AbortSignal.timeout(2300),
      redirect: 'error',
      headers: { Accept: 'application/json' }
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Prometheus HTTP error');
    }
    const payload = await response.json();
    if (payload.status !== 'success' || payload.data?.resultType !== (range ? 'matrix' : 'vector') ||
        !Array.isArray(payload.data.result)) throw new Error('Invalid Prometheus result');
    return { rows: payload.data.result, partial: Boolean(payload.warnings?.length) };
  } catch {
    throw new PrometheusUnavailable();
  }
}

function sample(value) {
  if (!Array.isArray(value) || typeof value[1] !== 'string' || !value[1].trim()) return null;
  const number = Number(value[1]);
  return Number.isFinite(number) ? number : null;
}

module.exports = { queryPrometheus, sample, PrometheusUnavailable };
