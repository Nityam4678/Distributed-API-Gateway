const mongoose = require('mongoose');
const AppError = require('../../../common/errors/app-error');
const User = require('../../auth/models/user.model');
const Log = require('../../logging/models/log.model');

function findIndex(plan) {
  if (!plan || typeof plan !== 'object') return null;
  if (plan.indexName) return plan.indexName;
  const children = [plan.queryPlan, plan.winningPlan, plan.inputStage, ...(plan.inputStages || []), ...(plan.shards || [])];
  for (const child of children) {
    const index = findIndex(child);
    if (index) return index;
  }
  return null;
}

async function compareExplains(indexedQuery, unindexedQuery, samePredicate) {
  const queries = [indexedQuery, unindexedQuery].map((query) => query.maxTimeMS(1800).explain('executionStats'));
  if (!samePredicate) return Promise.all(queries);
  return (await Promise.allSettled(queries)).map((result) => result.status === 'fulfilled' ? result.value : null);
}

function summarizeExplain(explainResult) {
  if (!explainResult) return null;
  const executionStats = explainResult.executionStats || {};
  const winningPlan = explainResult.queryPlanner?.winningPlan || {};

  return {
    executionTimeMillis: executionStats.executionTimeMillis ?? null,
    nReturned: executionStats.nReturned ?? null,
    totalKeysExamined: executionStats.totalKeysExamined ?? null,
    totalDocsExamined: executionStats.totalDocsExamined ?? null,
    stage: winningPlan.queryPlan?.stage || winningPlan.stage || winningPlan.inputStage?.stage || null,
    indexName: findIndex(winningPlan)
  };
}

async function getUsersPerformance({ samePredicate = false } = {}) {
  if (mongoose.connection.readyState !== 1) {
    throw new AppError('MongoDB is not connected', 503);
  }

  const indexedQuery = User.find({ role: 'user', isActive: true }).sort({ createdAt: -1 }).limit(25);
  const unindexedQuery = samePredicate ? indexedQuery.clone().hint({ $natural: 1 })
    : User.find({ name: /a/i, isActive: true }).sort({ createdAt: -1 }).limit(25);

  const [indexedExplain, unindexedExplain] = await compareExplains(indexedQuery, unindexedQuery, samePredicate);

  return {
    collection: 'users',
    indexedQuery: {
      filter: { role: 'user', isActive: true },
      sort: { createdAt: -1 },
      limit: 25,
      summary: summarizeExplain(indexedExplain)
    },
    unindexedQuery: {
      filter: samePredicate ? { role: 'user', isActive: true } : { name: /a/i, isActive: true },
      sort: { createdAt: -1 },
      limit: 25,
      summary: summarizeExplain(unindexedExplain)
    },
    recommendation: 'The compound index { role: 1, isActive: 1, createdAt: -1 } accelerates the indexed query by matching the filter and sort pattern in order.'
  };
}

async function getLogsPerformance({ samePredicate = false } = {}) {
  if (mongoose.connection.readyState !== 1) {
    throw new AppError('MongoDB is not connected', 503);
  }

  const filter = samePredicate ? { type: 'request', status: 200 } : { service: 'gateway', status: 200 };
  const indexedQuery = Log.find(filter).sort({ timestamp: -1 }).limit(25);
  const unindexedQuery = samePredicate ? indexedQuery.clone().hint({ $natural: 1 })
    : Log.find({ message: /health/i }).sort({ timestamp: -1 }).limit(25);

  const [indexedExplain, unindexedExplain] = await compareExplains(indexedQuery, unindexedQuery, samePredicate);

  return {
    collection: 'logs',
    indexedQuery: {
      filter,
      sort: { timestamp: -1 },
      limit: 25,
      summary: summarizeExplain(indexedExplain)
    },
    unindexedQuery: {
      filter: samePredicate ? filter : { message: /health/i },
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