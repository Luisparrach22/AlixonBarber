import {
  loginBodySchema,
  sessionLoginResponseSchema,
  sessionRefreshResponseSchema,
} from '@barber/shared';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { login, logout, REFRESH_TOKEN_DAYS, refresh } from '../../domain/auth/auth-service';
import { DomainError } from '../../domain/errors';
import { type AdminOptions, errorResponses } from './options';

const COOKIE = 'admin_session';

// Sesión del panel web: igual que /auth, pero el token de renovación va en una cookie que el
// JavaScript de la página no puede leer (SEC-47). Los esquemas de respuesta lo quitan del cuerpo.
export const webSessionRoutes: FastifyPluginAsyncZod<AdminOptions> = async (app, deps) => {
  const cookieOptions = {
    path: '/api/v1/admin/session',
    httpOnly: true,
    sameSite: 'strict',
    secure: deps.secureCookie,
  } as const;
  const newCookieOptions = { ...cookieOptions, maxAge: REFRESH_TOKEN_DAYS * 24 * 60 * 60 };

  await app.register(cookie);
  await app.register(rateLimit, {
    global: false,
    errorResponseBuilder: () => new DomainError('RATE_LIMITED'),
  });
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
  });

  app.post(
    '/session',
    {
      // SEC-30
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
      schema: {
        body: loginBodySchema,
        response: { 200: sessionLoginResponseSchema, ...errorResponses },
      },
    },
    async (request, reply) => {
      const session = await login(deps, request.body, request.headers['user-agent']);
      reply.setCookie(COOKIE, session.refreshToken, newCookieOptions);
      return session;
    },
  );

  app.post(
    '/session/refresh',
    { schema: { response: { 200: sessionRefreshResponseSchema, ...errorResponses } } },
    async (request, reply) => {
      const token = request.cookies[COOKIE];
      if (!token) throw new DomainError('UNAUTHORIZED');
      const tokens = await refresh(deps, token, request.headers['user-agent']);
      reply.setCookie(COOKIE, tokens.refreshToken, newCookieOptions);
      return tokens;
    },
  );

  app.delete(
    '/session',
    { schema: { response: { 204: z.undefined(), ...errorResponses } } },
    async (request, reply) => {
      const token = request.cookies[COOKIE];
      if (token) await logout(deps, token);
      return reply.clearCookie(COOKIE, cookieOptions).status(204).send();
    },
  );
};
