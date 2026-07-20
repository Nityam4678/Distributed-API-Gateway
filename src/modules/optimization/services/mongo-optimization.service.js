const mongoose = require('mongoose');
const AppError = require('../../../common/errors/app-error');
const User = require('../../auth/models/user.model');
const Log = require('../../logging/models/log.model');

function summarizeExplain(explainResult) {
  const executionStats = explainResult.executionStats || {};
  const winningPlan = explainResult.queryPlanner?.winningPlan || {};

  return {
    executionTimeMillis: executionStats.executionTimeMillis ?? null,
    nReturned: executionStats.nReturned ?? null,
    totalKeysExamined: executionStats.totalKeysExamined ?? null,
    totalDocsExamined: executionStats.totalDocsExamined ?? null,
    stage: winningPlan.stage || winningPlan.inputStage?.stage || null,
    indexName: winningPlan.indexName || winningPlan.inputStage?.indexName || null
  };
}

async function getUsersPerformance() {
  if (mongoose.connection.readyState !== 1) {
    throw new AppError('MongoDB is not connected', 503);
  }

  const indexedQuery = User.find({ role: 'user', isActive: true }).sort({ createdAt: -1 }).limit(25);
  const unindexedQuery = User.find({ name: /a/i, isActive: true }).sort({ createdAt: -1 }).limit(25);

  const [indexedExplain, unindexedExplain] = await Promise.all([
    indexedQuery.explain('executionStats'),
    unindexedQuery.explain('executionStats')
  ]);

  return {
    collection: 'users',
    indexedQuery: {
      filter: { role: 'user', isActive: true },
      sort: { createdAt: -1 },
      limit: 25,
      summary: summarizeExplain(indexedExplain)
    },
    unindexedQuery: {
      filter: { name: /a/i, isActive: true },
      sort: { createdAt: -1 },
      limit: 25,
      summary: summarizeExplain(unindexedExplain)
    },
    recommendation: 'The compound index { role: 1, isActive: 1, createdAt: -1 } accelerates the indexed query by matching the filter and sort pattern in order.'
  };
}

async function getLogsPerformance() {
  if (mongoose.connection.readyState !== 1) {
    throw new AppError('MongoDB is not connected', 503);
  }

  const indexedQuery = Log.find({ service: 'gateway', status: 200 }).sort({ timestamp: -1 }).limit(25);
  const unindexedQuery = Log.find({ message: /health/i }).sort({ timestamp: -1 }).limit(25);

  const [indexedExplain, unindexedExplain] = await Promise.all([
    indexedQuery.explain('executionStats'),
    unindexedQuery.explain('executionStats')
  ]);

  return {
    collection: 'logs',
    indexedQuery: {
      filter: { service: 'gateway', status: 200 },
      sort: { timestamp: -1 },
      limit: 25,
      summary: summarizeExplain(indexedExplain)
    },
    unindexedQuery: {
      filter: { message: /health/i },
      sort: { timestamp: -1 },
      limit: 25,
      summary: summarizeExplain(unindexedExplain)
    },
    recommendation: 'The compound index { service: 1, status: 1, timestamp: -1 } improves common gateway log lookups because the equality filters appear before the sort field.'
  };
}

module.exports = {
  getUsersPerformance,
  getLogsPerformance,
  summarizeExplain
};