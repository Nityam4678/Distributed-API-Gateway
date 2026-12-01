const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { setTimeout: wait } = require('node:timers/promises');
const AppError = require('../../common/errors/app-error');
const { validate, uuid } = require('./config');
const { writeLease, usable } = require('./lease');
const { probeReport, summarize } = require('./probes');

const terminal = new Set(['completed', 'cancelled', 'failed']);

function createExperiments(directory, { probe = probeReport, pause = wait, now = Date.now } = {}) {
  fs.mkdirSync(directory, { recursive: true });
  const reports = new Map();
  let current;
  let stopped = false;
  const reportFile = (id) => path.join(directory, `${id}.report`);
  function save(report) {
    const file = reportFile(report.id);
    fs.writeFileSync(file + '.tmp', JSON.stringify(report), { mode: 0o600 });
    fs.renameSync(file + '.tmp', file);
  }
  function audit(report, action, actor = 'worker') {
    report.audit.push({ action, actor, at: now() });
    save(report);
  }
  function trim() {
    const history = [...reports.values()].filter(({ stage }) => terminal.has(stage)).sort((a, b) => b.createdAt - a.createdAt);
    for (const report of history.slice(50)) { fs.unlinkSync(reportFile(report.id)); reports.delete(report.id); }
  }

  writeLease(directory, null);
  for (const file of fs.readdirSync(directory)) {
    const id = file.slice(0, -7);
    if (!file.endsWith('.report') || !uuid.test(id)) continue;
    const report = JSON.parse(fs.readFileSync(reportFile(id), 'utf8'));
    if (report.id !== id) continue;
    if (!terminal.has(report.stage)) {
      report.stage = 'failed';
      report.endedAt ??= report.startedAt ? Math.min(now(), report.expiresAt) : null;
      report.finishedAt = now();
      report.reason = 'Coordinator restarted. Fault lease cleared.';
      audit(report, 'restart_rollback');
    }
    reports.set(id, report);
  }
  trim();

  async function run(record) {
    const { report, control, recovery } = record;
    let ordinal = 0;
    let failures = false;
    const phases = { before: [], during: [], after: [] };
    async function collect(phase, signal) {
      const result = await probe(report.config, report.id, ++ordinal, signal);
      if (signal.aborted) return null;
      if (phase === 'during' && result.at >= report.expiresAt) return null;
      phases[phase].push(result);
      report.measurements[phase] = summarize(phases[phase]);
      return result;
    }
    try {
      for (let i = 0; i < 4 && !control.signal.aborted; i++) {
        await collect('before', control.signal);
        if (i < 3) await pause(700, undefined, { signal: control.signal });
      }
      if (!control.signal.aborted && !phases.before.some(({ healthy }) => healthy === true)) {
        throw new AppError('Affected target did not pass baseline health checks', 409);
      }
      if (!control.signal.aborted) {
        const startedAt = now();
        const expiresAt = startedAt + report.config.seconds * 1000;
        const lease = { id: report.id, scenario: report.config.scenario, target: report.config.target, startedAt, expiresAt };
        writeLease(directory, lease);
        Object.assign(report, { stage: 'during', startedAt, expiresAt });
        audit(report, 'fault_armed');
        await pause(250, undefined, { signal: control.signal });
        while (!control.signal.aborted && usable(lease, now())) {
          await collect('during', control.signal);
          await pause(700, undefined, { signal: control.signal });
        }
      }
    } catch (error) {
      if (!control.signal.aborted) {
        failures = true;
        report.reason = error instanceof AppError ? error.message : 'Could not apply the fault experiment';
      }
    } finally {
      if (report.startedAt) {
        let cleared = true;
        try { writeLease(directory, null); }
        catch { cleared = false; failures = true; report.reason = 'Immediate rollback failed. Fault lease expires automatically.'; }
        report.endedAt = cleared ? Math.min(report.expiresAt, now()) : report.expiresAt;
        report.stage = 'after';
        audit(report, cleared ? 'rollback' : 'lease_expiry_pending');
      }
    }

    if (report.startedAt && !stopped) {
      try {
        if (report.endedAt > now()) await pause(report.endedAt - now(), undefined, { signal: recovery.signal });
        await pause(250, undefined, { signal: recovery.signal });
        let consecutive = 0;
        for (let i = 0; i < 6 && !stopped; i++) {
          const sample = await collect('after', recovery.signal);
          const dataPlaneScenario = ['catalog-errors', 'catalog-latency'].includes(report.config.scenario);
          if (sample?.healthy && (!dataPlaneScenario || sample.status >= 200 && sample.status < 400)) consecutive++;
          else consecutive = 0;
          if (consecutive >= 2 && report.recoveryMs == null) {
            report.recoveryMs = Math.max(0, sample.at - report.endedAt);
            audit(report, 'recovery_observed');
          }
          if (i >= 3 && report.recoveryMs != null) break;
          if (i < 5) await pause(1000, undefined, { signal: recovery.signal });
        }
      } catch { report.reason ||= 'Recovery probes were unavailable'; }
    }
    report.stage = failures ? 'failed' : control.signal.aborted ? 'cancelled' : 'completed';
    report.finishedAt = now();
    audit(report, report.stage);
    trim();
  }

  return {
    list(actor) {
      return [...reports.values()].sort((a, b) => b.createdAt - a.createdAt)
        .map((report) => ({ ...report, canCancel: report.actor === actor && ['before', 'during'].includes(report.stage) }));
    },
    start(actor, input) {
      const config = validate(input);
      if (stopped || current) throw new AppError('Only one fault experiment may run at a time', 409);
      const report = { id: randomUUID(), actor, config, stage: 'before', createdAt: now(), startedAt: null, expiresAt: null,
        endedAt: null, finishedAt: null, recoveryMs: null, reason: null, measurements: {}, audit: [] };
      audit(report, 'started', actor);
      reports.set(report.id, report);
      const record = { report, control: new AbortController(), recovery: new AbortController() };
      current = record;
      record.task = run(record).catch(() => {
        // Readers enforce the lease expiry even if the coordinator loses storage.
        Object.assign(report, { stage: 'failed', finishedAt: now(), reason: 'Could not persist the experiment' });
        stopped = true;
      }).finally(() => { current = undefined; });
      return report;
    },
    cancel(actor, id) {
      const report = reports.get(id);
      if (!report || report.actor !== actor) throw new AppError('Experiment not found', 404);
      if (current?.report === report && ['before', 'during'].includes(report.stage) && !current.control.signal.aborted) {
        current.control.abort();
        audit(report, 'cancel_requested', actor);
      }
      return report;
    },
    stop() {
      stopped = true;
      current?.control.abort();
      current?.recovery.abort();
      return current?.task;
    }
  };
}

module.exports = { createExperiments };
