const { createHmac, timingSafeEqual } = require('node:crypto');
const { enabled, key } = require('./config');

function labIdentity(req, service) {
  if (!enabled || key.length < 32 || service !== 'catalog' || req.method !== 'GET') return null;
  const label = req.get('x-load-test-id');
  const signature = req.get('x-nexus-lab-proof');
  if (typeof label !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(label) ||
      typeof signature !== 'string' || !/^[a-f0-9]{64}$/.test(signature)) return null;
  const expected = createHmac('sha256', key).update(`nexus-rate-limit:${label}`).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex')) ? label : null;
}

module.exports = { labIdentity };
