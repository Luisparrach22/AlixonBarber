import type {
  CreateBarberBody,
  CreateServiceBody,
  CreateTimeOffBody,
  DateRangeQuery,
  TimeOff,
  UpdateBarberBody,
  UpdateServiceBody,
  UpdateSettingsBody,
  WorkingHours,
} from '@barber/shared';
import type { TimeOff as TimeOffRow } from '../../generated/prisma/client';
import type { Db, DbTransaction } from '../../infra/db';
import { localDayBounds } from '../../lib/time';
import { auditAdmin } from '../audit';
import { DomainError } from '../errors';
import { getSettings } from './catalog';

const byDisplayOrder = [{ displayOrder: 'asc' }, { name: 'asc' }] as const;

// Barberos

export function listBarbers(db: Db) {
  return db.barber.findMany({ orderBy: [...byDisplayOrder] });
}

async function requireBarber(db: Db | DbTransaction, id: string) {
  if (!(await db.barber.findUnique({ where: { id } }))) throw new DomainError('NOT_FOUND');
}

export function createBarber(db: Db, adminId: string, data: CreateBarberBody) {
  return db.$transaction(async (tx) => {
    const barber = await tx.barber.create({ data });
    await auditAdmin(tx, {
      adminId,
      action: 'barber.created',
      entityType: 'barber',
      entityId: barber.id,
      metadata: data,
    });
    return barber;
  });
}

export function updateBarber(db: Db, adminId: string, id: string, data: UpdateBarberBody) {
  return db.$transaction(async (tx) => {
    await requireBarber(tx, id);
    const barber = await tx.barber.update({ where: { id }, data });
    await auditAdmin(tx, {
      adminId,
      action: 'barber.updated',
      entityType: 'barber',
      entityId: id,
      metadata: data,
    });
    return barber;
  });
}

// Horario semanal

export async function getWorkingHours(db: Db, barberId: string) {
  await requireBarber(db, barberId);
  return db.workingHours.findMany({
    where: { barberId },
    orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }],
  });
}

export async function replaceWorkingHours(
  db: Db,
  adminId: string,
  barberId: string,
  { ranges }: WorkingHours,
) {
  await db.$transaction(async (tx) => {
    await requireBarber(tx, barberId);
    // Se bloquea al barbero para que dos cambios a la vez no mezclen sus tramos
    await tx.$queryRaw`select id from barbers where id = ${barberId}::uuid for update`;
    await tx.workingHours.deleteMany({ where: { barberId } });
    // Si hay tramos solapados falla la restricción working_hours_no_overlap
    await tx.workingHours.createMany({ data: ranges.map((range) => ({ ...range, barberId })) });
    await auditAdmin(tx, {
      adminId,
      action: 'working_hours.replaced',
      entityType: 'barber',
      entityId: barberId,
      metadata: { ranges },
    });
  });
  return getWorkingHours(db, barberId);
}

// Ausencias

function toTimeOff(row: TimeOffRow): TimeOff {
  return {
    id: row.id,
    barberId: row.barberId,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    reason: row.reason,
  };
}

// Las que tocan algún día del rango, aunque empiecen antes o acaben después
export async function listTimeOff(db: Db, { from, to }: DateRangeQuery): Promise<TimeOff[]> {
  const { timezone } = await getSettings(db);
  const rows = await db.timeOff.findMany({
    where: {
      startsAt: { lt: localDayBounds(to, timezone).end.toJSDate() },
      endsAt: { gt: localDayBounds(from, timezone).start.toJSDate() },
    },
    orderBy: { startsAt: 'asc' },
  });
  return rows.map(toTimeOff);
}

export function createTimeOff(db: Db, adminId: string, data: CreateTimeOffBody): Promise<TimeOff> {
  return db.$transaction(async (tx) => {
    if (data.barberId) await requireBarber(tx, data.barberId);
    const timeOff = await tx.timeOff.create({ data });
    await auditAdmin(tx, {
      adminId,
      action: 'time_off.created',
      entityType: 'time_off',
      entityId: timeOff.id,
    });
    return toTimeOff(timeOff);
  });
}

export async function deleteTimeOff(db: Db, adminId: string, id: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const { count } = await tx.timeOff.deleteMany({ where: { id } });
    if (count === 0) throw new DomainError('NOT_FOUND');
    await auditAdmin(tx, {
      adminId,
      action: 'time_off.deleted',
      entityType: 'time_off',
      entityId: id,
    });
  });
}

// Servicios

export function listServices(db: Db) {
  return db.service.findMany({ orderBy: [...byDisplayOrder] });
}

export function createService(db: Db, adminId: string, data: CreateServiceBody) {
  return db.$transaction(async (tx) => {
    const service = await tx.service.create({ data });
    await auditAdmin(tx, {
      adminId,
      action: 'service.created',
      entityType: 'service',
      entityId: service.id,
      metadata: data,
    });
    return service;
  });
}

export function updateService(db: Db, adminId: string, id: string, data: UpdateServiceBody) {
  return db.$transaction(async (tx) => {
    if (!(await tx.service.findUnique({ where: { id } }))) throw new DomainError('NOT_FOUND');
    const service = await tx.service.update({ where: { id }, data });
    await auditAdmin(tx, {
      adminId,
      action: 'service.updated',
      entityType: 'service',
      entityId: id,
      metadata: data,
    });
    return service;
  });
}

// Ajustes del negocio

export function updateSettings(db: Db, adminId: string, data: UpdateSettingsBody) {
  return db.$transaction(async (tx) => {
    const settings = await tx.businessSettings.update({ where: { id: 1 }, data });
    await auditAdmin(tx, {
      adminId,
      action: 'settings.updated',
      entityType: 'business_settings',
      metadata: data,
    });
    return settings;
  });
}
