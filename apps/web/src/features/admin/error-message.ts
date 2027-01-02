import { ApiError } from '../../lib/api-client';

const MESSAGES: Partial<Record<ApiError['code'], string>> = {
  ACCOUNT_LOCKED: 'Demasiados intentos. Espera 15 minutos y vuelve a probar.',
  INVALID_STATUS_TRANSITION: 'Esta cita ya no admite ese cambio.',
  NETWORK_ERROR: 'No hay conexión con el servidor.',
  SERVICE_NAME_TAKEN: 'Ya hay un servicio con ese nombre.',
  SLOT_NOT_OFFERED: 'Esa hora ya no está disponible. Elige otra.',
  SLOT_TAKEN: 'Esa hora se acaba de ocupar. Elige otra.',
  RATE_LIMITED: 'Demasiados intentos. Espera un minuto.',
  VALIDATION_ERROR: 'Revisa los datos: hay algún valor que no es válido.',
  WORKING_HOURS_OVERLAP: 'Hay tramos que se solapan el mismo día.',
};

export function errorMessage(error: unknown): string {
  const message = error instanceof ApiError ? MESSAGES[error.code] : undefined;
  return message ?? 'No pudimos guardar los cambios. Inténtalo de nuevo.';
}
