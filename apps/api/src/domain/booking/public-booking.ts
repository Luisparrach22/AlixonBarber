import type { PublicBooking } from '@barber/shared';
import type { Appointment, Barber } from '../../generated/prisma/client';
import type { Db } from '../../infra/db';

// Solo los datos que puede ver el cliente (SEC-54)
function toPublicBooking(appointment: Appointment & { barber: Barber }): PublicBooking {
  const { barber } = appointment;
  return {
    id: appointment.id,
    status: appointment.status,
    start: appointment.startsAt.toISOString(),
    end: appointment.endsAt.toISOString(),
    barber: { id: barber.id, name: barber.name, photoUrl: barber.photoUrl },
    service: {
      name: appointment.serviceName,
      durationMinutes: appointment.durationMinutes,
      priceCop: appointment.priceCop,
    },
    customerName: appointment.customerName,
  };
}

export async function getBooking(db: Db, id: string): Promise<PublicBooking> {
  const appointment = await db.appointment.findUniqueOrThrow({
    where: { id },
    include: { barber: true },
  });
  return toPublicBooking(appointment);
}

export async function findByIdempotencyKey(
  db: Db,
  idempotencyKey: string,
): Promise<PublicBooking | null> {
  const appointment = await db.appointment.findUnique({
    where: { idempotencyKey },
    include: { barber: true },
  });
  return appointment && toPublicBooking(appointment);
}
