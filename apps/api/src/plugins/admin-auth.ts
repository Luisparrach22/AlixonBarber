import type { FastifyRequest } from 'fastify';
import { verifyAccessToken } from '../domain/auth/access-token';
import { DomainError } from '../domain/errors';
import type { Clock } from '../lib/time';

declare module 'fastify' {
  interface FastifyRequest {
    // Solo tiene valor en las rutas de administración protegidas
    adminId: string;
  }
}

export function requireAdmin(deps: { clock: Clock; jwtSecret: string }) {
  return async (request: FastifyRequest) => {
    const token = /^Bearer (\S+)$/.exec(request.headers.authorization ?? '')?.[1];
    if (!token) throw new DomainError('UNAUTHORIZED');
    request.adminId = await verifyAccessToken(deps, token);
  };
}
