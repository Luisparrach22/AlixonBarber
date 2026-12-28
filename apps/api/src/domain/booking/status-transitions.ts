import type { DateTime } from 'luxon';
import type { AppointmentStatus } from '../../generated/prisma/enums';
import { DomainError } from '../errors';

interface CurrentAppointment {
  status: AppointmentStatus;
  startsAt: Date;
}

// Comprueba el cambio de estado (RN-14) y devuelve los campos que hay que guardar en la cita
export function applyStatusChange(
  appointment: CurrentAppointment,
  newStatus: AppointmentStatus,
  now: DateTime,
  cancelReason?: string,
) {
  if (appointment.status !== 'CONFIRMED' || newStatus === 'CONFIRMED') {
    throw new DomainError('INVALID_STATUS_TRANSITION');
  }
  if (newStatus === 'CANCELLED') {
    return { status: newStatus, cancelledAt: now.toJSDate(), cancelReason };
  }

  // Una cita que todavía no ha empezado no se puede completar ni marcar como no presentada
  if (appointment.startsAt > now.toJSDate()) throw new DomainError('INVALID_STATUS_TRANSITION');
  if (newStatus === 'COMPLETED') return { status: newStatus, completedAt: now.toJSDate() };
  return { status: newStatus };
}
