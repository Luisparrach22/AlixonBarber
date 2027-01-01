import { ApiError } from '../../lib/api-client';

const MESSAGES: Partial<Record<ApiError['code'], string>> = {
  ACCOUNT_LOCKED: 'Demasiados intentos. Espera 15 minutos y vuelve a probar.',
  INVALID_STATUS_TRANSITION: 'Esta cita ya no admite ese cambio.',
  NETWORK_ERROR: 'No hay conexión con el servidor.',
  RATE_LIMITED: 'Demasiados intentos. Espera un minuto.',
};

export function errorMessage(error: unknown): string {
  const message = error instanceof ApiError ? MESSAGES[error.code] : undefined;
  return message ?? 'No pudimos guardar los cambios. Inténtalo de nuevo.';
}
