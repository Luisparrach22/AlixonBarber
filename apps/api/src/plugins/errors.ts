import { ERROR_STATUS, type ErrorCode } from '@barber/shared';
import type { FastifyError, FastifyInstance, FastifyReply } from 'fastify';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';
import { DomainError } from '../domain/errors';

const ERROR_MESSAGES: Record<ErrorCode, string> = {
  VALIDATION_ERROR: 'Los datos enviados no son válidos.',
  UNAUTHORIZED: 'Debes iniciar sesión.',
  FORBIDDEN: 'No tienes permiso para hacer esto.',
  NOT_FOUND: 'No encontramos lo que buscas.',
  TOKEN_INVALID: 'Este enlace no es válido.',
  TOKEN_EXPIRED: 'Este enlace ya caducó.',
  TOKEN_REVOKED: 'Este enlace se sustituyó por uno más nuevo.',
  BARBER_NOT_AVAILABLE: 'Ese barbero no está disponible.',
  SERVICE_NOT_AVAILABLE: 'Ese servicio no está disponible.',
  SLOT_NOT_OFFERED: 'Esa hora no está disponible.',
  SLOT_TAKEN: 'Esa hora se acaba de ocupar.',
  BOOKING_LIMIT_REACHED: 'Ya tienes el máximo de citas pendientes.',
  LINK_RATE_LIMITED: 'Ya te enviamos un enlace hace poco.',
  INVALID_STATUS_TRANSITION: 'La cita no puede cambiar a ese estado.',
  WORKING_HOURS_OVERLAP: 'Los tramos de horario se solapan.',
  SERVICE_NAME_TAKEN: 'Ya existe un servicio con ese nombre.',
  ACCOUNT_LOCKED: 'Demasiados intentos. Espera unos minutos.',
  RATE_LIMITED: 'Demasiadas peticiones. Espera un momento.',
  INTERNAL_ERROR: 'Algo salió mal. Inténtalo de nuevo.',
};

function sendError(
  reply: FastifyReply,
  code: ErrorCode,
  details?: Record<string, unknown>,
  message = ERROR_MESSAGES[code],
) {
  return reply.status(ERROR_STATUS[code]).send({
    error: { code, message, details },
    requestId: reply.request.id,
  });
}

export function registerErrors(app: FastifyInstance) {
  app.setNotFoundHandler((_request, reply) => sendError(reply, 'NOT_FOUND'));

  app.setErrorHandler((error: FastifyError | DomainError, request, reply) => {
    if (error instanceof DomainError) {
      return sendError(reply, error.code, error.details, error.userMessage);
    }

    if (hasZodFastifySchemaValidationErrors(error)) {
      const issues = error.validation.map((issue) => ({
        // De '/barberId' a 'barberId'
        path: issue.instancePath.slice(1).replaceAll('/', '.'),
        message: issue.message ?? '',
      }));
      return sendError(reply, 'VALIDATION_ERROR', { issues });
    }

    // Errores 4xx del propio Fastify, por ejemplo un JSON mal formado
    if ('statusCode' in error && error.statusCode && error.statusCode < 500) {
      return sendError(reply, 'VALIDATION_ERROR', {
        issues: [{ path: '', message: 'La petición no se puede leer.' }],
      });
    }

    request.log.error({ err: error }, 'Error inesperado');
    return sendError(reply, 'INTERNAL_ERROR');
  });
}
