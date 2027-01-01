import {
  type LoginBody,
  sessionLoginResponseSchema,
  sessionRefreshResponseSchema,
} from '@barber/shared';
import { z } from 'zod';
import { apiRequest, isUnauthorized, type RequestOptions } from '../../lib/api-client';

// El token de acceso dura 15 minutos. El de renovación está en una cookie que aquí no se puede
// leer: el navegador la envía solo a /admin/session (SEC-47).
const STORAGE_KEY = 'admin-access-token';
const LOCK = 'admin-session';

export async function login(body: LoginBody) {
  const session = await apiRequest('/admin/session', sessionLoginResponseSchema, { body });
  sessionStorage.setItem(STORAGE_KEY, session.accessToken);
  return session.user;
}

export async function logout() {
  await navigator.locks.request(LOCK, () =>
    apiRequest('/admin/session', z.undefined(), { method: 'DELETE' }),
  );
  sessionStorage.removeItem(STORAGE_KEY);
}

// De una en una entre todas las pestañas: cada cookie sirve una sola vez, y usarla dos veces
// a la vez cerraría la sesión (docs/06-api-y-conexion.md §12)
function renewAccessToken(oldToken: string | null): Promise<string> {
  return navigator.locks.request(LOCK, async () => {
    // Otra petición de esta pestaña ya lo ha renovado mientras esta esperaba
    const current = sessionStorage.getItem(STORAGE_KEY);
    if (current && current !== oldToken) return current;

    const { accessToken } = await apiRequest(
      '/admin/session/refresh',
      sessionRefreshResponseSchema,
      { method: 'POST' },
    );
    sessionStorage.setItem(STORAGE_KEY, accessToken);
    return accessToken;
  });
}

// Ejecuta una petición con el token de acceso. Si falta o ha caducado, lo renueva y repite.
export async function withAccessToken<Result>(
  request: (accessToken: string) => Promise<Result>,
): Promise<Result> {
  const accessToken = sessionStorage.getItem(STORAGE_KEY);
  if (accessToken) {
    try {
      return await request(accessToken);
    } catch (error) {
      if (!isUnauthorized(error)) throw error;
    }
  }
  return request(await renewAccessToken(accessToken));
}

export function adminRequest<Schema extends z.ZodType>(
  path: string,
  schema: Schema,
  options?: RequestOptions,
): Promise<z.output<Schema>> {
  return withAccessToken((accessToken) =>
    apiRequest(`/admin${path}`, schema, { ...options, accessToken }),
  );
}
