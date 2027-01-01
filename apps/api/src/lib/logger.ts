import type { Env } from '../config/env';

// Datos sensibles que nunca deben aparecer en los logs (SEC-70)
const REDACTED_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-booking-token"]',
  'req.headers["x-hub-signature-256"]',
  '*.password',
  '*.refreshToken',
  '*.token',
  '*.waId',
  '*.to_wa_id',
];

// Solo los campos conocidos: los errores de Prisma llevan en "meta" datos de la fila (SEC-70)
function serializeError(error: Error & { code?: string }) {
  return { type: error.name, code: error.code, message: error.message, stack: error.stack ?? '' };
}

export function loggerOptions(level: Env['LOG_LEVEL']) {
  return { level, redact: REDACTED_PATHS, serializers: { err: serializeError } };
}
