import { z } from 'zod';
import { ERROR_STATUS, type ErrorCode } from '../errors';

const errorCodes = Object.keys(ERROR_STATUS) as ErrorCode[];

// Formato de error común a toda la API (docs/06-api-y-conexion.md §1)
export const errorResponseSchema = z.object({
  error: z.object({
    code: z.enum(errorCodes),
    message: z.string(),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
  requestId: z.string(),
});

export type ErrorResponse = z.infer<typeof errorResponseSchema>;
