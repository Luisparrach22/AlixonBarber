import type { Env } from '../config/env';

// Datos sensibles que nunca deben aparecer en los logs (SEC-70)
const REDACTED_PATHS = [
  'req.headers.authorization',
  'req.headers["x-booking-token"]',
  'req.headers["x-hub-signature-256"]',
  '*.password',
  '*.refreshToken',
  '*.token',
  '*.waId',
  '*.to_wa_id',
];

export function loggerOptions(level: Env['LOG_LEVEL']) {
  return { level, redact: REDACTED_PATHS };
}
