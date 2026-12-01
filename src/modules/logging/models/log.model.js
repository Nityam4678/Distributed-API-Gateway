const mongoose = require('mongoose');

const logSchema = new mongoose.Schema(
  {
    level: {
      type: String,
      required: true,
      index: true
    },
    type: {
      type: String,
      required: true,
      index: true
    },
    message: {
      type: String,
      required: true
    },
    ip: {
      type: String,
      default: null,
      index: true
    },
    method: {
      type: String,
      default: null,
      index: true
    },
    url: {
      type: String,
      default: null,
      index: true
    },
    status: {
      type: Number,
      default: null,
      index: true
    },
    latencyMs: {
      type: Number,
      default: null
    },
    responseTimeMs: {
      type: Number,
      default: null
    },
    user: {
      type: String,
      default: null,
      index: true
    },
    timestamp: {
      type: Date,
      required: true,
      default: Date.now,
      index: true
    },
    requestId: {
      type: String,
      default: null,
      index: true
    },
    route: {
      type: String,
      default: null,
      index: true
    },
    service: {
      type: String,
      default: null,
      index: true
    },
    observedRoute: { type: String, default: null },
    instance: { type: String, default: null },
    cacheHit: { type: Boolean, default: null },
    cacheStatus: { type: String, enum: ['hit', 'miss', 'error', 'bypass'], default: null },
    traceId: { type: String, index: true, default: null },
    trace: { type: [mongoose.Schema.Types.Mixed], default: undefined, select: false },
    upstreamAttempted: { type: Boolean, default: null },
    meta: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    }
  },
  {
    versionKey: false
  }
);

logSchema.index({ timestamp: -1, status: 1, method: 1, requestId: 1 });
logSchema.index({ service: 1, status: 1, timestamp: -1 });
logSchema.index({ user: 1, timestamp: -1 });

const Log = mongoose.model('Log', logSchema);

module.exports = Log;