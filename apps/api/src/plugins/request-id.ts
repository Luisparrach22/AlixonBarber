import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

// Se limita el formato porque el valor del cliente acaba en los logs y en la respuesta
const requestIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

export function createRequestId(req: Pick<IncomingMessage, 'headers'>): string {
  const result = requestIdSchema.safeParse(req.headers['x-request-id']);
  return result.success ? result.data : randomUUID();
}

export function registerRequestId(app: FastifyInstance) {
  app.addHook('onRequest', async (request, reply) => {
    reply.header('X-Request-Id', request.id);
  });
}
