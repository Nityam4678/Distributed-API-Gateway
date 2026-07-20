const fs = require('fs');
const path = require('path');
const { createLogger, format, transports } = require('winston');
const env = require('./env');

const logsDirectory = path.join(process.cwd(), 'logs');
fs.mkdirSync(logsDirectory, { recursive: true });

const logFormat = format.combine(
  format.timestamp(),
  format.errors({ stack: true }),
  format.splat(),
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
    new transports.File({
      filename: path.join(logsDirectory, 'combined.log')
    }),
    new transports.File({
      filename: path.join(logsDirectory, 'error.log'),
      level: 'error'
    })
  ]
});

module.exports = logger;