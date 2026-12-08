const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { knownServices } = require('../observability/utilities/deployment');
const { historicalReports } = require('../traffic-lab/jobs');

const root = path.resolve(__dirname, '../../..');
const docs = ['README.md', 'docs/nexus-observability.md', 'performance/README.md'];
const benchmarkDocs = [100, 500, 1000].map((users) => `performance/reports/${users}-users.md`);
const incidentPath = 'docs/incidents';
const privateKey = /-----BEGIN [^-\r\n]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-\r\n]*PRIVATE KEY-----|$)/g;

function sanitize(text) {
  return text.replace(privateKey, (key) => '[redacted key]' + (key.match(/\n/g) ?? []).join(''))
    .replace(/\b(?:authorization|password|credentials?|jwt[_ -]?secret|api[_ -]?key|access[_ -]?token|refresh[_ -]?token|cookie)["']?\s*[=:][ \t]*[^\r\n]+/gi, '[redacted]')
    .replace(/\bBearer\s+[\w.~+/=-]+|\beyJ[\w-]+\.[\w-]+\.[\w-]+|\b(?:sk|ghp|gho|xoxb)[-_][\w-]{10,}|\b(?:AKIA|ASIA)[A-Z0-9]{16}/gi, '[redacted]')
    .replace(/(?:https?|mongodb(?:\+srv)?|rediss?):\/\/[^\s/@]+:[^\s/@]+@[^\s)]+/gi, '[redacted connection]')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[redacted email]');
}

function chunk(text, source, kind = 'documentation') {
  const chunks = [];
  const sourceLines = sanitize(text).split(/\r?\n/);
  let heading = source, lines = [], first = 1;
  function finish(last) {
    const content = lines.join('\n').trim();
    if (content) chunks.push({ kind, source, heading, lines: [first, last], text: content });
    lines = [];
  }
  sourceLines.forEach((raw, index) => {
    const line = raw.slice(0, 500);
    const header = /^#{1,4}\s+(.*)/.exec(line);
    if (header || lines.join('').length + line.length > 950) finish(index);
    if (header) heading = sanitize(header[1]).slice(0, 100);
    if (!lines.length) first = index + 1;
    if (!/^\s*(?:!\[|<!--)|\b(?:jwt_secret|grafana_password|private_key|nexus_ai_api_key)\b/i.test(line)) lines.push(line);
  });
  finish(sourceLines.length);
  return chunks;
}

async function readable(file) {
  try {
    const full = path.join(root, file);
    const stat = await fs.lstat(full);
    return stat.isFile() && stat.size <= 96_000 ? await fs.readFile(full, 'utf8') : '';
  } catch { return ''; }
}

const value = (number, unit = '') => Number.isFinite(number) ? Number(number.toFixed(2)) + unit : 'unavailable';
function reportText(result) {
  return `Throughput ${value(result.rps, ' req/s')}; P50 ${value(result.latency?.p50, ' ms')}; P95 ${value(result.latency?.p95, ' ms')}; ` +
    `P99 ${value(result.latency?.p99, ' ms')}; error rate excluding 429 ${value(result.errorRate, '%')}; HTTP 429 count ${value(result.blocked)}.`;
}

async function ingest() {
  const incidentDirectory = path.join(root, incidentPath);
  const directory = await fs.lstat(incidentDirectory).catch(() => null);
  const names = (directory?.isDirectory() ? await fs.readdir(incidentDirectory, { withFileTypes: true }).catch(() => []) : [])
    .filter((entry) => entry.isFile() && /^[a-z0-9][a-z0-9-]{0,60}\.md$/i.test(entry.name)).slice(0, 12);
  const incidentChunks = (await Promise.all(names.map(async ({ name }) => {
    const file = `${incidentPath}/${name}`;
    return chunk(await readable(file), file, 'incident').slice(0, 4);
  }))).flat();
  const documentation = (await Promise.all(docs.map(async (file) => chunk(await readable(file), file)))).flat();
  const benchmarkNotes = (await Promise.all(benchmarkDocs.map(async (file) => {
    const notes = chunk(await readable(file), file, 'benchmark').slice(0, 3);
    return notes.map((note) => ({ ...note, heading: `Historical report · ${note.heading}` }));
  }))).flat();
  const registry = knownServices.map(({ id, prefix, requiresAuth, rateLimited }) => ({ kind: 'documentation',
    source: 'src/gateway/config/service-registry.js', heading: `${id} registry entry`, nodes: [id],
    text: `${id} is registered at ${prefix}. Gateway JWT required: ${requiresAuth ? 'yes' : 'no'}. ` +
      `Rate limiting configured for route: ${rateLimited ? 'yes' : 'no'}. Registry configuration does not establish actual health.` }));
  const reports = historicalReports().map(({ config, result }) => ({ kind: 'benchmark',
    source: `performance/reports/${config.vus}-users.json`, heading: `Historical benchmark · ${config.vus} VUs`, text: reportText(result) }));
  const important = /cache|rate limit|routing|health|architecture|observability|service/i;
  documentation.sort((a, b) => Number(important.test(b.heading)) - Number(important.test(a.heading)));
  const coreDocs = documentation.filter(({ source }) => source === 'docs/nexus-observability.md');
  const supplementary = documentation.filter(({ source }) => source !== 'docs/nexus-observability.md');
  return [...registry, ...reports, ...coreDocs, ...incidentChunks, ...benchmarkNotes, ...supplementary].slice(0, 96);
}

function normalized(vector) {
  if (!Array.isArray(vector) || !vector.length || vector.length > 8192 || vector.some((item) => !Number.isFinite(item))) throw new Error('Invalid embedding vector');
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  if (!norm || !Number.isFinite(norm)) throw new Error('Invalid embedding norm');
  return Float32Array.from(vector, (value) => value / norm);
}

const stop = new Set(['the', 'are', 'has', 'was', 'been', 'when', 'how', 'why', 'which', 'with', 'from', 'this', 'that', 'can', 'using', 'for', 'and']);
const terms = (text) => new Set((text.toLowerCase().match(/[a-z\d-]{3,}/g) ?? []).filter((word) => !stop.has(word)));
function createKnowledge(load = ingest) {
  let state, reading;
  return {
    async search(provider, question, topic, signal) {
      if (!state || Date.now() - state.loaded > 60_000) {
        reading ??= load().then((docs) => {
          const revision = createHash('sha256').update(JSON.stringify(docs)).digest('hex');
          state = revision === state?.revision ? { ...state, loaded: Date.now() } : { docs, revision, loaded: Date.now() };
          return state;
        }).finally(() => { reading = null; });
        await reading;
      }
      const index = state;
      const words = terms(question);
      let embedding;
      if (provider && index.docs.length && Date.now() >= (index.retryAt || 0)) {
        try {
          if (!index.vectors) {
            // Shared index preparation has its own provider timeout and is safe to reuse between requests.
            index.build ??= provider.embed(index.docs.map(({ heading, text }) => heading + '\n' + text))
              .then((vectors) => { index.vectors = vectors.map(normalized); }).finally(() => { index.build = null; });
          }
          const [vectors] = await Promise.all([provider.embed([question], signal), index.build]);
          embedding = normalized(vectors[0]);
          if (index.vectors?.some((vector) => vector.length !== embedding.length)) throw new Error('Inconsistent embeddings');
        } catch {
          embedding = null;
          if (!index.vectors) index.retryAt = Date.now() + 30_000;
        }
      }
      const candidates = index.docs.flatMap((doc, i) => {
        if (doc.kind === 'incident' && topic !== 'incidents' || doc.kind === 'benchmark' && topic !== 'tests') return [];
        const tokens = terms(doc.heading + ' ' + doc.text);
        const overlap = [...words].filter((word) => tokens.has(word)).length;
        const score = embedding ? index.vectors[i].reduce((sum, item, j) => sum + item * embedding[j], 0) + Math.min(3, overlap) * .06 : overlap;
        return score > (embedding ? .15 : 0) ? [{ doc, score }] : [];
      });
      return { docs: candidates.sort((a, b) => b.score - a.score).slice(0, 4).map(({ doc }) => doc),
        semantic: Boolean(embedding), hasIncidents: index.docs.some(({ kind }) => kind === 'incident') };
    }
  };
}

module.exports = { sanitize, chunk, ingest, createKnowledge, reportText, value };
