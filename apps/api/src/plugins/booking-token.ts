import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { DomainError } from '../domain/errors';

const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

// El token solo se acepta en esta cabecera, nunca en la URL (SEC-13)
export function getBookingToken(request: FastifyRequest): string {
  const result = tokenSchema.safeParse(request.headers['x-booking-token']);
  if (!result.success) throw new DomainError('TOKEN_INVALID');
  return result.data;
}
