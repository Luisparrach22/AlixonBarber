import Fastify, { type FastifyInstance } from 'fastify';
import type { Env } from './config/env';
import { registerHealth } from './http/health';
import { loggerOptions } from './lib/logger';
import { registerErrors } from './plugins/errors';
import { createRequestId, registerRequestId } from './plugins/request-id';

export function buildApp(env: Pick<Env, 'LOG_LEVEL'>): FastifyInstance {
  const app = Fastify({
    logger: loggerOptions(env.LOG_LEVEL),
    genReqId: createRequestId,
  });

  registerRequestId(app);
  registerErrors(app);
  registerHealth(app);

  return app;
}
