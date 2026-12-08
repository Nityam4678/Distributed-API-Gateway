const User = require('../auth/models/user.model');
const logger = require('../../config/logger');
const { connectMongo, disconnectMongo } = require('../../config/mongo');
const { signAccessToken } = require('../../common/security/jwt');
const { hasMonitoringSecret } = require('./utilities/auth');
const { randomBytes } = require('node:crypto');
const bcrypt = require('bcrypt');

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email || !hasMonitoringSecret()) {
    throw new Error('Set a strong gateway JWT_SECRET and supply an active administrator email.');
  }
  try {
    logger.silent = true;
    await connectMongo();
    let user = await User.findOne({ email }).select('_id role isActive').lean();
    if (!user && process.argv[3] === '--create') {
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Supply a valid operator email.');
      const passwordHash = await bcrypt.hash(randomBytes(32).toString('hex'), 12);
      user = await User.create({ email, passwordHash, name: 'Monitoring operator', role: 'admin' });
    }
    if (user?.role !== 'admin' || !user.isActive) throw new Error('No active administrator found.');
    process.stdout.write(signAccessToken({ type: 'access' }, { subject: String(user._id) }) + '\n');
  } finally {
    await disconnectMongo();
  }
}

main().catch((error) => {
  process.stderr.write(error.message + '\n');
  process.exitCode = 1;
});
