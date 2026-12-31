import type {
  AdminAppointment,
  AdminAppointmentDetail,
  ChangeStatusBody,
  ListAppointmentsQuery,
  ListAppointmentsResponse,
} from '@barber/shared';
import {
  type Appointment,
  type Barber,
  type Customer,
  Prisma,
} from '../../generated/prisma/client';
import type { Db } from '../../infra/db';
import { type Clock, localDayBounds } from '../../lib/time';
import { auditAdmin } from '../audit';
import { getSettings } from '../catalog/catalog';
import { DomainError } from '../errors';
import { applyStatusChange } from './status-transitions';

const relations = { barber: true, customer: true } as const;

type FullAppointment = Appointment & { barber: Barber; customer: Customer };

function toAdminAppointment(appointment: FullAppointment): AdminAppointment {
  const { barber, customer } = appointment;
  return {
    id: appointment.id,
    status: appointment.status,
    source: appointment.source,
    start: appointment.startsAt.toISOString(),
    end: appointment.endsAt.toISOString(),
    barber: { id: barber.id, name: barber.name },
    service: {
      id: appointment.serviceId,
      name: appointment.serviceName,
      durationMinutes: appointment.durationMinutes,
      priceCop: appointment.priceCop,
    },
    customer: { name: appointment.customerName, waId: customer.waId },
    cancelReason: appointment.cancelReason,
    createdAt: appointment.createdAt.toISOString(),
  };
}

export async function listAppointments(
  db: Db,
  query: ListAppointmentsQuery,
): Promise<ListAppointmentsResponse> {
  const { date, barberId, status, limit, cursor } = query;
  const { timezone } = await getSettings(db);
  // El esquema garantiza que viene "date", o bien "from" y "to"
  const { start } = localDayBounds(date ?? query.from!, timezone);
  const { end } = localDayBounds(date ?? query.to!, timezone);

  const where: Prisma.AppointmentWhereInput = {
    startsAt: { gte: start.toJSDate(), lt: end.toJSDate() },
    barberId,
    status,
  };
  if (cursor) {
    const [lastStart = '', lastId] = cursor.split('_');
    where.OR = [{ startsAt: { gt: lastStart } }, { startsAt: lastStart, id: { gt: lastId } }];
  }

  const rows = await db.appointment.findMany({
    where,
    include: relations,
    orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    // Se pide una de más para saber si hay otra página. Un día se devuelve siempre entero.
    take: date ? undefined : limit + 1,
  });
  const hasMore = !date && rows.length > limit;
  const items = (hasMore ? rows.slice(0, limit) : rows).map(toAdminAppointment);
  const last = items.at(-1);
  return { items, nextCursor: hasMore && last ? `${last.start}_${last.id}` : null };
}

export async function getAppointment(db: Db, id: string): Promise<AdminAppointmentDetail> {
  const row = await db.appointment.findUnique({ where: { id }, include: relations });
  if (!row) throw new DomainError('NOT_FOUND');

  const previousAppointmentsCount = await db.appointment.count({
    where: { customerId: row.customerId, startsAt: { lt: row.startsAt } },
  });
  const appointment = toAdminAppointment(row);
  return { ...appointment, customer: { ...appointment.customer, previousAppointmentsCount } };
}

export async function changeStatus(
  { db, clock }: { db: Db; clock: Clock },
  adminId: string,
  id: string,
  { status, cancelReason }: ChangeStatusBody,
): Promise<AdminAppointmentDetail> {
  await db.$transaction(async (tx) => {
    const appointment = await tx.appointment.findUnique({ where: { id } });
    if (!appointment) throw new DomainError('NOT_FOUND');

    // La condición va también en el update por si llegan dos cambios a la vez
    const { count } = await tx.appointment.updateMany({
      where: { id, status: 'CONFIRMED' },
      data: applyStatusChange(appointment, status, clock.now(), cancelReason),
    });
    if (count === 0) throw new DomainError('INVALID_STATUS_TRANSITION');

    if (status === 'CANCELLED') {
      // La confirmación que aún no ha salido ya no se envía
      await tx.outboxMessage.updateMany({
        where: { dedupeKey: `confirmation:${id}`, status: { in: ['PENDING', 'SENDING'] } },
        data: { status: 'FAILED', payload: Prisma.DbNull, lastError: 'APPOINTMENT_CANCELLED' },
      });
    }

    await auditAdmin(tx, {
      adminId,
      action: `appointment.${status.toLowerCase()}`,
      entityType: 'appointment',
      entityId: id,
    });
  });
  return getAppointment(db, id);
}
