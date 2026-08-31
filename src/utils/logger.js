import pino from 'pino';
import { env } from '../config/env.js';

const logger = pino({
  level: env.NODE_ENV === 'test' ? 'silent' : 'info',
  // RS-B05: ningún secreto puede aparecer en los logs.
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers["x-device-key"]',
      'req.body.password',
      'req.body.refresh_token',
      '*.passwordHash',
      '*.apiKeyHash',
    ],
    censor: '[REDACTADO]',
  },
});

export default logger;
