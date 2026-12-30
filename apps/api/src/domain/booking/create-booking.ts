import type { CreateAppointmentBody, CreateBookingBody, PublicBooking } from '@barber/shared';
import { DateTime } from 'luxon';
import type { AppointmentSource } from '../../generated/prisma/enums';
import type { Db, DbTransaction } from '../../infra/db';
import { toDomainError } from '../../infra/db-errors';
import { canReceiveText } from '../../infra/whatsapp/whatsapp-client';
import type { Clock } from '../../lib/time';
import { auditAdmin } from '../audit';
import { isSlotOffered } from '../availability/availability-service';
import { consumeToken, resolveToken } from '../booking-token/booking-token-service';
import { getActiveBarber, getActiveService, getSettings } from '../catalog/catalog';
import { DomainError } from '../errors';
import { confirmationMessage } from './confirmation-message';
import { findByIdempotencyKey } from './public-booking';

interface Deps {
  db: Db;
  clock: Clock;
}

interface PublicDeps extends Deps {
  tokenPepper: string;
}

export interface CreateBookingInput extends CreateBookingBody {
  token: string;
  idempotencyKey: string;
}

export interface CreateAdminBookingInput extends CreateAppointmentBody {
  adminId: string;
  idempotencyKey: string;
}

interface SlotInput {
  barberId: string;
  serviceId: string;
  start: string;
  skipMinLead?: boolean;
}

// Barbero, servicio y hora comprobados en el servidor, sin fiarse de lo que envía el cliente
async function loadSlot(deps: Deps, { barberId, serviceId, start, skipMinLead }: SlotInput) {
  const { db } = deps;
  const barber = await getActiveBarber(db, barberId);
  const service = await getActiveService(db, serviceId);
  const settings = await getSettings(db);

  const slot = {
    barberId,
    serviceDurationMin: service.durationMinutes,
    start: DateTime.fromISO(start, { zone: 'utc' }),
    skipMinLead,
  };
  if (!(await isSlotOffered(deps, slot))) throw new DomainError('SLOT_NOT_OFFERED');
  return { barber, service, settings, start: slot.start };
}

type LoadedSlot = Awaited<ReturnType<typeof loadSlot>>;

// Las reservas de un mismo barbero entran de una en una. Sin esto, varias inserciones a la vez
// sobre appointments_no_overlap se bloquean entre sí (deadlock) en lugar de dar SLOT_TAKEN.
async function lockBarber(tx: DbTransaction, barberId: string) {
  await tx.$queryRaw`select id from barbers where id = ${barberId}::uuid for update`;
}

interface AppointmentData {
  customer: { id: string; waId: string };
  customerName: string;
  source: AppointmentSource;
  idempotencyKey: string;
  sendConfirmation: boolean;
}

// Guarda la cita y, si toca, deja pendiente de envío su confirmación por WhatsApp
async function insertAppointment(
  tx: DbTransaction,
  { barber, service, settings, start }: LoadedSlot,
  { customer, customerName, source, idempotencyKey, sendConfirmation }: AppointmentData,
) {
  const end = start.plus({ minutes: service.durationMinutes });
  const appointment = await tx.appointment.create({
    data: {
      customerId: customer.id,
      barberId: barber.id,
      serviceId: service.id,
      startsAt: start.toJSDate(),
      endsAt: end.toJSDate(),
      blockedUntil: end.plus({ minutes: settings.bufferMinutes }).toJSDate(),
      source,
      customerName,
      serviceName: service.name,
      durationMinutes: service.durationMinutes,
      priceCop: service.priceCop,
      idempotencyKey,
    },
  });
  if (!sendConfirmation) return appointment;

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
  return appointment;
}

// Pasos 2 a 6 de docs/05-backend.md §4
async function insertBooking(deps: PublicDeps, input: CreateBookingInput): Promise<void> {
  const { db, clock } = deps;
  const { customerName, idempotencyKey } = input;

  const token = await resolveToken(deps, input.token);
  if (token.status === 'USED') throw new DomainError('TOKEN_EXPIRED');
  const { customer, tokenId } = token;

  const slot = await loadSlot(deps, input);

  const activeBookings = await db.appointment.count({
    where: {
      customerId: customer.id,
      status: 'CONFIRMED',
      startsAt: { gt: clock.now().toJSDate() },
    },
  });
  if (activeBookings >= slot.settings.maxActiveBookingsPerCustomer) {
    throw new DomainError('BOOKING_LIMIT_REACHED');
  }

  await db.$transaction(async (tx) => {
    await lockBarber(tx, slot.barber.id);
    const appointment = await insertAppointment(tx, slot, {
      customer,
      customerName,
      source: 'WHATSAPP_WEB',
      idempotencyKey,
      sendConfirmation: true,
    });
    await consumeToken(tx, clock, tokenId, appointment.id);
    await tx.customer.update({ where: { id: customer.id }, data: { name: customerName } });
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

// Cita que apunta el dueño: sin token, sin antelación mínima y sin límite de citas por cliente
async function insertAdminBooking(deps: Deps, input: CreateAdminBookingInput): Promise<void> {
  const { adminId, customerWaId, customerName, idempotencyKey } = input;
  const slot = await loadSlot(deps, { ...input, skipMinLead: true });

  await deps.db.$transaction(async (tx) => {
    await lockBarber(tx, slot.barber.id);
    const customer = await tx.customer.upsert({
      where: { waId: customerWaId },
      create: { waId: customerWaId, name: customerName },
      update: { name: customerName },
    });
    const appointment = await insertAppointment(tx, slot, {
      customer,
      customerName,
      source: 'ADMIN',
      idempotencyKey,
      // Si el cliente no ha escrito hace poco, Meta rechazaría el mensaje
      sendConfirmation: canReceiveText(customer.lastInboundAt, deps.clock.now()),
    });
    await auditAdmin(tx, {
      adminId,
      action: 'appointment.created',
      entityType: 'appointment',
      entityId: appointment.id,
    });
  });
}

// Repetir la misma clave devuelve la cita que ya existe
async function insertOnce(
  db: Db,
  idempotencyKey: string,
  insert: () => Promise<void>,
): Promise<PublicBooking> {
  const existing = await findByIdempotencyKey(db, idempotencyKey);
  if (existing) return existing;

  let bookingError: unknown;
  try {
    await insert();
  } catch (error) {
    bookingError = error;
  }

  // Si falló porque otra petición con la misma clave se adelantó, la cita ya existe y se devuelve
  const booking = await findByIdempotencyKey(db, idempotencyKey);
  if (!booking) throw toDomainError(bookingError);
  return booking;
}

export function createBooking(deps: PublicDeps, input: CreateBookingInput) {
  return insertOnce(deps.db, input.idempotencyKey, () => insertBooking(deps, input));
}

export function createAdminBooking(deps: Deps, input: CreateAdminBookingInput) {
  return insertOnce(deps.db, input.idempotencyKey, () => insertAdminBooking(deps, input));
}
