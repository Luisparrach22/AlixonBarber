import type { Writable } from 'node:stream';
import helmet from '@fastify/helmet';
import Fastify, { type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { adminRoutes } from './http/admin/routes';
import type { AppDeps, AppEnv } from './http/deps';
import { registerHealth } from './http/health';
import { publicRoutes } from './http/public/routes';
import { whatsappWebhook } from './http/webhooks/whatsapp';
import { loggerOptions } from './lib/logger';
import { registerDocs } from './plugins/docs';
import { registerErrors } from './plugins/errors';
import { createRequestId, registerRequestId } from './plugins/request-id';

// Mensajes de validación en español
z.config(z.locales.es());

// logStream permite a los tests leer lo que se escribe en los logs
export async function buildApp(
  env: AppEnv,
  deps: AppDeps,
  logStream?: Writable,
): Promise<FastifyInstance> {
  const app = Fastify({
    logger: { ...loggerOptions(env.LOG_LEVEL), stream: logStream },
    genReqId: createRequestId,
    // SEC-31 y SEC-32
    bodyLimit: 100 * 1024,
    connectionTimeout: 30_000,
    requestTimeout: 30_000,
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  registerRequestId(app);
  registerErrors(app);
  await app.register(helmet);
  if (env.NODE_ENV === 'development') await registerDocs(app);

  registerHealth(app, deps.db);
  await app.register(publicRoutes, { prefix: '/api/v1/public', env, deps });
  await app.register(adminRoutes, {
    prefix: '/api/v1/admin',
    ...deps,
    jwtSecret: env.JWT_ACCESS_SECRET,
    secureCookie: env.NODE_ENV === 'production',
  });
  await app.register(whatsappWebhook, { prefix: '/webhooks', env, deps });

  return app;
}
