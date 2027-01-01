import type { FastifyPluginAsync } from 'fastify';
import { toDomainError } from '../../infra/db-errors';
import { requireAdmin } from '../../plugins/admin-auth';
import { appointmentRoutes } from './appointments';
import { authRoutes, openAuthRoutes } from './auth';
import { catalogRoutes } from './catalog';
import type { AdminOptions } from './options';
import { reportRoutes } from './reports';
import { webSessionRoutes } from './web-session';

export const adminRoutes: FastifyPluginAsync<AdminOptions> = async (
  app,
  { db, clock, jwtSecret, secureCookie },
) => {
  // Sin "prefix", que Fastify volvería a aplicar en cada grupo de rutas
  const options = { db, clock, jwtSecret, secureCookie };

  // Las restricciones de la base de datos se convierten en errores de la API (docs/04-datos.md §5)
  app.setErrorHandler((error) => {
    throw toDomainError(error);
  });

  await app.register(openAuthRoutes, options);
  await app.register(webSessionRoutes, options);

  // Todo lo que se registre aquí dentro pide el token de acceso
  await app.register(async (secured) => {
    secured.addHook('onRequest', requireAdmin(options));
    // Son datos personales: ningún intermediario debe guardar las respuestas
    secured.addHook('onRequest', async (_request, reply) => {
      reply.header('Cache-Control', 'no-store');
    });
    await secured.register(authRoutes, options);
    await secured.register(appointmentRoutes, options);
    await secured.register(catalogRoutes, options);
    await secured.register(reportRoutes, options);
  });
};
