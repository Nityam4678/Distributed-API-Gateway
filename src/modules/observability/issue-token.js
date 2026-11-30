const User = require('../auth/models/user.model');
const logger = require('../../config/logger');
const { connectMongo, disconnectMongo } = require('../../config/mongo');
const { signAccessToken } = require('../../common/security/jwt');
const { hasMonitoringSecret } = require('./utilities/auth');

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email || !hasMonitoringSecret()) {
    throw new Error('Set a strong gateway JWT_SECRET and supply an active administrator email.');
  }
  try {
    logger.silent = true;
    await connectMongo();
    const user = await User.findOne({ email, role: 'admin', isActive: true }).select('_id').lean();
    if (!user) throw new Error('No active administrator found.');
    process.stdout.write(signAccessToken({ type: 'access' }, { subject: String(user._id) }) + '\n');
  } finally {
    await disconnectMongo();
  }
}

main().catch((error) => {
  process.stderr.write(error.message + '\n');
  process.exitCode = 1;
});
