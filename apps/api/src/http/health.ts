import type { FastifyInstance } from 'fastify';
import { type Db, isDatabaseReady } from '../infra/db';

export function registerHealth(app: FastifyInstance, db: Db) {
  app.get('/health', async () => ({ status: 'ok' }));

  app.get('/ready', async (_request, reply) => {
    if (await isDatabaseReady(db)) return { status: 'ok' };
    return reply.status(503).send({ status: 'unavailable' });
  });
}
