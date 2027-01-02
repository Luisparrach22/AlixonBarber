import { type ErrorCode, errorResponseSchema } from '@barber/shared';
import type { z } from 'zod';
import { env } from './env';

const TIMEOUT_MS = 15_000;

export class ApiError extends Error {
  // NETWORK_ERROR: no hubo respuesta. CONTRACT_MISMATCH: la respuesta no tiene la forma esperada.
  readonly code: ErrorCode | 'NETWORK_ERROR' | 'CONTRACT_MISMATCH';
  readonly status: number;
  readonly requestId: string | null;

  constructor(
    code: ApiError['code'],
    message: string,
    status = 0,
    requestId: string | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.requestId = requestId;
  }
}

export interface RequestOptions {
  token?: string;
  // Panel del dueño
  accessToken?: string;
  // Por defecto GET, o POST si lleva body
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: object;
  idempotencyKey?: string;
}

export async function apiRequest<Schema extends z.ZodType>(
  path: string,
  schema: Schema,
  { token, accessToken, method, body, idempotencyKey }: RequestOptions = {},
): Promise<z.output<Schema>> {
  const headers = new Headers();
  if (token) headers.set('X-Booking-Token', token);
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  if (body) headers.set('Content-Type', 'application/json');
  if (idempotencyKey) headers.set('Idempotency-Key', idempotencyKey);

  let response: Response;
  let data: unknown;
  try {
    response = await fetch(`${env.VITE_API_URL}${path}`, {
      method: method ?? (body ? 'POST' : 'GET'),
      headers,
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.headers.get('Content-Type')?.includes('spreadsheet')) {
      // El Excel de los informes
      data = await response.blob();
    } else {
      // 204: sin contenido
      data = response.status === 204 ? undefined : await response.json();
    }
  } catch {
    throw new ApiError('NETWORK_ERROR', 'No hay conexión con el servidor.');
  }

  const requestId = response.headers.get('X-Request-Id');
  if (!response.ok) {
    const error = errorResponseSchema.safeParse(data);
    if (error.success) {
      const { code, message } = error.data.error;
      throw new ApiError(code, message, response.status, error.data.requestId);
    }
  } else {
    const result = schema.safeParse(data);
    if (result.success) return result.data;
  }
  throw new ApiError('CONTRACT_MISMATCH', 'Algo salió mal.', response.status, requestId);
}

// El enlace de reserva ya no sirve: caducado, usado, sustituido o inexistente
export function isTokenError(error: unknown): boolean {
  return error instanceof ApiError && error.code.startsWith('TOKEN_');
}

// La sesión del panel no existe o ha caducado
export function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'UNAUTHORIZED';
}
