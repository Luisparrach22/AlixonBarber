import {
  adminUserSchema,
  loginBodySchema,
  loginResponseSchema,
  refreshBodySchema,
  tokensResponseSchema,
} from '@barber/shared';
import rateLimit from '@fastify/rate-limit';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getAdmin, login, logout, refresh } from '../../domain/auth/auth-service';
import { DomainError } from '../../domain/errors';
import { type AdminOptions, errorResponses, withAdminToken } from './options';

// Las únicas rutas de administración que no piden el token de acceso
export const openAuthRoutes: FastifyPluginAsyncZod<AdminOptions> = async (app, deps) => {
  await app.register(rateLimit, {
    global: false,
    errorResponseBuilder: () => new DomainError('RATE_LIMITED'),
  });

  app.post(
    '/auth/login',
    {
      // SEC-30
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
      schema: {
        body: loginBodySchema,
        response: { 200: loginResponseSchema, ...errorResponses },
      },
    },
    async (request) => login(deps, request.body, request.headers['user-agent']),
  );

  app.post(
    '/auth/refresh',
    {
      schema: {
        body: refreshBodySchema,
        response: { 200: tokensResponseSchema, ...errorResponses },
      },
    },
    async (request) => refresh(deps, request.body.refreshToken, request.headers['user-agent']),
  );
};

export const authRoutes: FastifyPluginAsyncZod<AdminOptions> = async (app, deps) => {
  app.post(
    '/auth/logout',
    {
      schema: {
        ...withAdminToken,
        body: refreshBodySchema,
        response: { 204: z.undefined(), ...errorResponses },
      },
    },
    async (request, reply) => {
      await logout(deps, request.body.refreshToken, request.adminId);
      return reply.status(204).send();
    },
  );

  app.get(
    '/me',
    { schema: { ...withAdminToken, response: { 200: adminUserSchema, ...errorResponses } } },
    async (request) => getAdmin(deps.db, request.adminId),
  );
};
