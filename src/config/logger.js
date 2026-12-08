const fs = require('fs');
const path = require('path');
const { createLogger, format, transports } = require('winston');
const env = require('./env');

const logsDirectory = path.join(process.cwd(), 'logs');
const production = env.nodeEnv === 'production';
if (!production) fs.mkdirSync(logsDirectory, { recursive: true });

const redactError = format((info) => {
  if (!production) return info;
  delete info.err;
  delete info.error;
  delete info.stack;
  if (typeof info.message !== 'string') info.message = 'Application diagnostic';
  return info;
});

const logFormat = format.combine(
  format.timestamp(),
  format.errors({ stack: true }),
  format.splat(),
  redactError(),
  format.json()
);

const logger = createLogger({
  level: env.logLevel,
  defaultMeta: {
    service: 'distributed-api-gateway'
  },
  format: logFormat,
  transports: [
    new transports.Console({
      format: env.nodeEnv === 'production'
        ? logFormat
        : format.combine(
            format.colorize(),
            format.timestamp(),
            format.printf(({ timestamp, level, message, ...meta }) => {
              const serializedMeta = Object.keys(meta).length > 0 ? ` ${JSON.stringify(meta)}` : '';
              return `${timestamp} ${level}: ${message}${serializedMeta}`;
            })
          )
    }),
    ...(production ? [] : [
      new transports.File({ filename: path.join(logsDirectory, 'combined.log'), maxsize: 5_000_000, maxFiles: 2 }),
      new transports.File({ filename: path.join(logsDirectory, 'error.log'), level: 'error', maxsize: 5_000_000, maxFiles: 2 })
    ])
  ]
});

module.exports = logger;
