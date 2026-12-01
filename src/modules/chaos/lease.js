const fs = require('node:fs');
const path = require('node:path');
const { enabled, directory, validScenario, uuid, maxSeconds } = require('./config');

function usable(lease, now = Date.now()) {
  return lease && typeof lease.id === 'string' && uuid.test(lease.id) && validScenario(lease.scenario, lease.target) &&
    Number.isSafeInteger(lease.startedAt) && Number.isSafeInteger(lease.expiresAt) && lease.startedAt <= now &&
    lease.expiresAt > now && lease.expiresAt <= lease.startedAt + maxSeconds * 1000;
}

function leaseFile(dir) { return path.join(dir, 'active.json'); }

function writeLease(dir, value) {
  const file = leaseFile(dir);
  fs.writeFileSync(file + '.tmp', JSON.stringify(value), { mode: 0o644 });
  fs.renameSync(file + '.tmp', file);
}

let current;
function active(scenario, target) {
  return enabled && usable(current) && current.scenario === scenario && current.target === target ? current : null;
}

function watchLease(onCheck = () => {}) {
  if (!enabled) return () => {};
  function refresh() {
    try {
      const data = fs.readFileSync(leaseFile(directory), 'utf8');
      current = data.length <= 2048 ? JSON.parse(data) : null;
    } catch { current = null; }
    onCheck();
  }
  refresh();
  const timer = setInterval(refresh, 200);
  timer.unref();
  return () => { current = null; clearInterval(timer); };
}

module.exports = { active, usable, watchLease, writeLease };
