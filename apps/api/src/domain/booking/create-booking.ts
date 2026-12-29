import type { CreateBookingBody, PublicBooking } from '@barber/shared';
import { DateTime } from 'luxon';
import type { Db } from '../../infra/db';
import { toDomainError } from '../../infra/db-errors';
import type { Clock } from '../../lib/time';
import { isSlotOffered } from '../availability/availability-service';
import { consumeToken, resolveToken } from '../booking-token/booking-token-service';
import { getActiveBarber, getActiveService, getSettings } from '../catalog/catalog';
import { DomainError } from '../errors';
import { confirmationMessage } from './confirmation-message';
import { findByIdempotencyKey } from './public-booking';

interface Deps {
  db: Db;
  clock: Clock;
  tokenPepper: string;
}

export interface CreateBookingInput extends CreateBookingBody {
  token: string;
  idempotencyKey: string;
}

// Pasos 2 a 6 de docs/05-backend.md §4
async function insertBooking(deps: Deps, input: CreateBookingInput): Promise<void> {
  const { db, clock } = deps;
  const { barberId, serviceId, customerName, idempotencyKey } = input;

  const token = await resolveToken(deps, input.token);
  if (token.status === 'USED') throw new DomainError('TOKEN_EXPIRED');
  const { customer, tokenId } = token;

  const barber = await getActiveBarber(db, barberId);
  const service = await getActiveService(db, serviceId);
  const settings = await getSettings(db);

  const start = DateTime.fromISO(input.start, { zone: 'utc' });
  const slot = { barberId, serviceDurationMin: service.durationMinutes, start };
  if (!(await isSlotOffered(deps, slot))) throw new DomainError('SLOT_NOT_OFFERED');

  const activeBookings = await db.appointment.count({
    where: {
      customerId: customer.id,
      status: 'CONFIRMED',
      startsAt: { gt: clock.now().toJSDate() },
    },
  });
  if (activeBookings >= settings.maxActiveBookingsPerCustomer) {
    throw new DomainError('BOOKING_LIMIT_REACHED');
  }

  const end = start.plus({ minutes: service.durationMinutes });

  await db.$transaction(async (tx) => {
    // Las reservas de un mismo barbero entran de una en una. Sin esto, varias inserciones a la vez
    // sobre appointments_no_overlap se bloquean entre sí (deadlock) en lugar de dar SLOT_TAKEN.
    await tx.$queryRaw`select id from barbers where id = ${barberId}::uuid for update`;

    const appointment = await tx.appointment.create({
      data: {
        customerId: customer.id,
        barberId,
        serviceId,
        startsAt: start.toJSDate(),
        endsAt: end.toJSDate(),
        blockedUntil: end.plus({ minutes: settings.bufferMinutes }).toJSDate(),
        source: 'WHATSAPP_WEB',
        customerName,
        serviceName: service.name,
        durationMinutes: service.durationMinutes,
        priceCop: service.priceCop,
        idempotencyKey,
      },
    });
    await consumeToken(tx, clock, tokenId, appointment.id);
    await tx.customer.update({ where: { id: customer.id }, data: { name: customerName } });
    await tx.outboxMessage.create({
      data: {
        kind: 'BOOKING_CONFIRMATION',
        toWaId: customer.waId,
        status: 'PENDING',
        dedupeKey: `confirmation:${appointment.id}`,
        payload: {
          body: confirmationMessage({
            customerName,
            serviceName: service.name,
            barberName: barber.name,
            start,
            priceCop: service.priceCop,
            address: settings.address,
            timezone: settings.timezone,
          }),
        },
      },
    });
    await tx.auditLog.create({
      data: {
        actorType: 'CUSTOMER',
        actorId: customer.id,
        action: 'appointment.created',
        entityType: 'appointment',
        entityId: appointment.id,
      },
    });
  });
}

export async function createBooking(deps: Deps, input: CreateBookingInput): Promise<PublicBooking> {
  const existing = await findByIdempotencyKey(deps.db, input.idempotencyKey);
  if (existing) return existing;

  let bookingError: unknown;
  try {
    await insertBooking(deps, input);
  } catch (error) {
    bookingError = error;
  }

  // Si falló porque otra petición con la misma clave se adelantó, la cita ya existe y se devuelve
  const booking = await findByIdempotencyKey(deps.db, input.idempotencyKey);
  if (!booking) throw toDomainError(bookingError);
  return booking;
}
