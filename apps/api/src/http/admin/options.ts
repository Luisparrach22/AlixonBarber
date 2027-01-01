import { errorResponseSchema } from '@barber/shared';
import type { AppDeps } from '../deps';

export interface AdminOptions extends AppDeps {
  jwtSecret: string;
  // En local no hay HTTPS, y Safari no guarda cookies Secure sin él
  secureCookie: boolean;
}

// Partes comunes de los esquemas de estas rutas
export const withAdminToken = { security: [{ adminToken: [] }] };
export const errorResponses = { '4xx': errorResponseSchema };
