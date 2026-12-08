const path = require('node:path');
const fs = require('node:fs');
const { createInterface } = require('node:readline');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const AppError = require('../../common/errors/app-error');
const { catalogPath, targetOrigin, validateJob, key } = require('./config');
const { createProgress, readSummary } = require('./results');

const reports = path.resolve(__dirname, '../../../performance/reports');
const script = path.resolve(reports, '../k6/10-users.mjs');
const terminal = new Set(['completed', 'failed', 'cancelled']);

function runnerArgs(job, output) {
  const { vus, duration, ramp, intervalMs, maxRps } = job.config;
  return ['run', '--quiet', '--no-color', '--no-usage-report', '--out', 'json',
    '-e', 'NEXUS_LAB=true', '-e', `NEXUS_VUS=${vus}`, '-e', `DURATION=${duration}s`, '-e', `NEXUS_RAMP=${ramp}s`,
    '-e', `PAUSE_SECONDS=${intervalMs / 1000}`, '-e', `NEXUS_MAX_RPS=${maxRps}`, '-e', `NEXUS_SUMMARY=${output}`,
    '-e', `LOAD_TEST_ID=${job.id}`, '-e', `BASE_URL=${targetOrigin}`, '-e', `TARGET_PATH=${catalogPath}`, script];
}

function historicalReports() {
  return [100, 500, 1000].flatMap((vus) => {
    try {
      const result = readSummary(JSON.parse(fs.readFileSync(path.join(reports, `${vus}-users.json`), 'utf8')));
      return [{ id: `report-${vus}`, label: `${vus} VUs · repository report`, config: { vus }, result }];
    } catch { return []; }
  });
}

function createJobs(directory, launch = spawn) {
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const jobs = new Map();
  let active, stopping = false;
  const file = (id) => path.join(directory, `${id}.json`);
  function persist(job, next = {}) {
    const updated = { ...job, ...next };
    const target = file(job.id);
    fs.writeFileSync(target + '.tmp', JSON.stringify(updated), { mode: 0o600 });
    fs.renameSync(target + '.tmp', target);
    Object.assign(job, next);
  }
  for (const fileName of fs.readdirSync(directory)) {
    if (/^[0-9a-f-]{36}(?:\.summary|\.json\.tmp)$/i.test(fileName)) {
      fs.rmSync(path.join(directory, fileName), { force: true });
      continue;
    }
    if (!/^[0-9a-f-]{36}\.json$/i.test(fileName)) continue;
    const job = JSON.parse(fs.readFileSync(path.join(directory, fileName), 'utf8'));
    if (`${job.id}.json` !== fileName) continue;
    if (!terminal.has(job.state)) persist(job, { state: 'failed', message: 'Worker restarted before the test finished', finishedAt: Date.now() });
    jobs.set(job.id, job);
  }
  function trim() {
    const old = [...jobs.values()].filter((job) => terminal.has(job.state)).sort((a, b) => b.createdAt - a.createdAt);
    for (const job of old.slice(100)) { fs.unlinkSync(file(job.id)); jobs.delete(job.id); }
  }
  trim();

  function describe(job) {
    const { owner, ...record } = job;
    return { ...record, live: active?.job === job ? active.progress.read(Date.now()) : job.live ?? null };
  }
  function find(owner, id) {
    const job = jobs.get(id);
    if (!job || job.owner !== owner) throw new AppError('Load test not found', 404);
    return job;
  }
  function pump() {
    if (active || stopping) return;
    const job = [...jobs.values()].find((item) => item.state === 'queued');
    if (!job) return;
    const startedAt = Date.now();
    const progress = createProgress(startedAt);
    const output = path.join(directory, `${job.id}.summary`);
    const run = { job, progress, reason: null };
    active = run;
    let processHandle, deadline, force, launchError;
    function finish(code) {
      if (active !== run) return;
      clearTimeout(deadline);
      clearTimeout(force);
      const finishedAt = Date.now();
      let state = 'failed', message = launchError || 'k6 did not complete the test', result;
      if (run.reason === 'cancelled') { state = 'cancelled'; message = 'Cancelled by operator'; }
      else if (run.reason === 'timeout') message = 'Test exceeded its time limit';
      else if (run.reason === 'shutdown') message = 'Worker stopped before the test finished';
      else if (code === 0) {
        try {
          result = readSummary(JSON.parse(fs.readFileSync(output, 'utf8')));
          if (result.requests > 0 && result.rps !== null) { state = 'completed'; message = null; }
          else message = 'k6 did not record request samples';
        } catch { message = 'k6 did not write a readable result'; }
      }
      try {
        fs.rmSync(output, { force: true });
        persist(job, { state, message, result: state === 'completed' ? result : null, finishedAt, live: progress.read(finishedAt) });
        trim();
      } catch {
        Object.assign(job, { state: 'failed', message: 'Could not persist the load test result', finishedAt });
        stopping = true;
      }
      active = undefined;
      queueMicrotask(pump);
      run.resolve?.();
    }
    run.stop = (reason) => {
      if (run.reason) return;
      run.reason = reason;
      processHandle?.kill('SIGINT');
      force = setTimeout(() => processHandle?.kill('SIGKILL'), 2000);
    };
    try {
      persist(job, { state: 'running', startedAt });
      processHandle = launch('k6', runnerArgs(job, output), {
        shell: false, windowsHide: true, cwd: path.dirname(script), stdio: ['ignore', 'pipe', 'ignore'],
        env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: directory,
          K6_NO_USAGE_REPORT: 'true', NEXUS_LAB_SIGNING_KEY: key }
      });
      createInterface({ input: processHandle.stdout }).on('line', (line) => progress.ingest(line));
      processHandle.once('error', () => { launchError = 'Could not start the configured k6 runner'; });
      processHandle.once('close', finish);
      deadline = setTimeout(() => run.stop('timeout'), (job.config.duration + 15) * 1000);
    } catch { launchError = 'Could not start the load test'; finish(null); }
  }

  return {
    list(owner) { return [...jobs.values()].reverse().filter((job) => job.owner === owner).map(describe); },
    get(owner, id) { return describe(find(owner, id)); },
    enqueue(owner, input) {
      const config = validateJob(input);
      const pending = [...jobs.values()].filter((job) => !terminal.has(job.state));
      if (stopping) throw new AppError('Load test worker is unavailable', 503);
      if (pending.length >= 4 || pending.some((job) => job.owner === owner)) throw new AppError('A test is already pending for this account or the queue is full', 409);
      const job = { id: randomUUID(), owner, config, state: 'queued', createdAt: Date.now(), startedAt: null, finishedAt: null };
      persist(job);
      jobs.set(job.id, job);
      setImmediate(pump);
      return describe(job);
    },
    cancel(owner, id) {
      const job = find(owner, id);
      if (job.state === 'queued') {
        persist(job, { state: 'cancelled', message: 'Cancelled by operator', finishedAt: Date.now() });
        trim();
      }
      if (active?.job === job) active.stop('cancelled');
      return describe(job);
    },
    stop() {
      stopping = true;
      if (!active) return Promise.resolve();
      return new Promise((resolve) => { active.resolve = resolve; active.stop('shutdown'); });
    }
  };
}

module.exports = { createJobs, runnerArgs, historicalReports };
