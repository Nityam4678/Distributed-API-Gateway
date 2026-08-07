const mongoose = require('mongoose');
const env = require('./env');
const logger = require('./logger');

// This pauses execution for a specified number of milliseconds.
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withRetry(operation, label, attempts = 5, delayMs = 1000) {
  let lastError;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      logger.warn({ err: error, attempt, attempts, label }, `${label} connection attempt failed`);

      if (attempt < attempts) {
        await sleep(delayMs * attempt);
      }
    }
  }

  throw lastError;
}

async function connectMongo() {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

    //serverSelectionTimeoutMS: 5000 ==> Try to find a MongoDB server, but if you can't 
    // connect within 5 seconds, stop trying and throw an error.
  await withRetry(() => mongoose.connect(env.mongoUri, {
    serverSelectionTimeoutMS: 5000 
  }), 'MongoDB');

  logger.info({ mongoUri: env.mongoUri }, 'MongoDB connected');

  return mongoose.connection;
}

async function disconnectMongo() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info('MongoDB disconnected');
  }
}

module.exports = {
  connectMongo,
  disconnectMongo
};