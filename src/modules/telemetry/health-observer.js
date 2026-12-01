const { randomUUID } = require('node:crypto');

function statusObserver(readHealth, ingest, report = () => {}) {
  let previous = new Map();
  let busy = false;
  let stopped = false;

  async function check() {
    if (busy || stopped) return;
    busy = true;
    try {
      const { nodes, observedAt } = await readHealth(true);
      if (stopped) return;
      const current = new Map();
      for (const { id, status } of nodes) {
        current.set(id, status);
        if (previous.has(id) && previous.get(id) !== status) {
          ingest({
            version: 1, eventId: randomUUID(), timestamp: Date.parse(observedAt), type: 'service.status_changed',
            destinationNode: id, previousStatus: previous.get(id), status
          });
        }
      }
      previous = current;
    } catch {
      report('Telemetry health observation failed');
    } finally {
      busy = false;
    }
  }

  return { check, stop: () => { stopped = true; } };
}

module.exports = { statusObserver };
