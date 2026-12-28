import { z } from 'zod';
import { DomainError } from '../domain/errors';

// Forma en la que Prisma entrega el error original de Postgres
const prismaErrorSchema = z.object({
  meta: z.object({
    driverAdapterError: z.object({
      cause: z.object({ originalCode: z.string(), originalMessage: z.string() }),
    }),
  }),
});

export function getPgError(error: unknown) {
  const result = prismaErrorSchema.safeParse(error);
  if (!result.success) return null;

  const { originalCode, originalMessage } = result.data.meta.driverAdapterError.cause;
  return { code: originalCode, message: originalMessage };
}

// Traduce las restricciones de docs/04-datos.md §5. Cualquier otro error se devuelve sin cambios.
export function toDomainError(error: unknown): unknown {
  const pgError = getPgError(error);
  if (!pgError) return error;

  // El mensaje de Postgres siempre incluye el nombre de la restricción
  const { code, message } = pgError;
  if (code === '23P01' && message.includes('appointments_no_overlap')) {
    return new DomainError('SLOT_TAKEN');
  }
  if (code === '23P01' && message.includes('working_hours_no_overlap')) {
    return new DomainError('WORKING_HOURS_OVERLAP');
  }
  if (code === '23505' && message.includes('services_name_key')) {
    return new DomainError('SERVICE_NAME_TAKEN');
  }
  if (code === '23514') {
    return new DomainError('VALIDATION_ERROR');
  }
  return error;
}
