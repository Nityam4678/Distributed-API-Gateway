function configuration(env = process.env) {
  const model = env.NEXUS_AI_MODEL;
  const embeddings = env.NEXUS_AI_EMBEDDING_MODEL;
  const key = env.NEXUS_AI_API_KEY;
  const base = env.NEXUS_AI_BASE_URL;
  if (!model || !embeddings || !base) return null;
  try {
    const url = new URL(base);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    const internal = env.NEXUS_AI_INTERNAL_PROVIDER === 'true' && url.href === 'http://nexus-ai:11434/v1';
    if (url.username || url.password || url.search || url.hash ||
      !(url.protocol === 'https:' || url.protocol === 'http:' && (local || internal))) return null;
    return { base: url.href.replace(/\/$/, ''), key: internal ? undefined : key, model, embeddings,
      tokenLimit: url.hostname === 'api.openai.com' ? 'max_completion_tokens' : 'max_tokens' };
  } catch { return null; }
}

// Other providers implement the same complete and embed methods.
function createProvider(config = configuration(), send = fetch) {
  if (!config) return null;
  async function request(endpoint, body, signal) {
    const timeout = AbortSignal.timeout(10_000);
    const response = await send(config.base + endpoint, {
      method: 'POST', redirect: 'error', signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
      headers: { 'Content-Type': 'application/json', ...(config.key ? { Authorization: 'Bearer ' + config.key } : {}) },
      body: JSON.stringify(body)
    });
    const limit = endpoint === '/embeddings' ? 8 * 1024 * 1024 : 128 * 1024;
    if (!response.ok || !response.body || Number(response.headers.get('content-length')) > limit) {
      await response.body?.cancel();
      throw new Error('Model provider unavailable');
    }
    const chunks = [];
    let bytes = 0;
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > limit) throw new Error('Model response exceeded its size limit');
      chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }
  return {
    async embed(input, signal) {
      const { data } = await request('/embeddings', { model: config.embeddings, input }, signal);
      if (!Array.isArray(data) || data.length !== input.length) throw new Error('Invalid embeddings');
      const sorted = [...data].sort((a, b) => a.index - b.index);
      if (sorted.some(({ index }, position) => index !== position)) throw new Error('Invalid embedding indices');
      return sorted.map(({ embedding }) => embedding);
    },
    async complete(messages, signal) {
      const result = await request('/chat/completions', { model: config.model, messages, [config.tokenLimit || 'max_tokens']: 400 }, signal);
      const output = result.choices?.[0]?.message?.content;
      if (typeof output !== 'string' || output.length > 6000) throw new Error('Invalid assistant response');
      return output;
    }
  };
}

module.exports = { configuration, createProvider };
