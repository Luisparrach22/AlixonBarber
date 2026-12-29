import type { Db, DbTransaction } from '../../infra/db';
import { DomainError } from '../errors';

// La tabla business_settings tiene una sola fila, con id = 1
export function getSettings(db: Db | DbTransaction) {
  return db.businessSettings.findUniqueOrThrow({ where: { id: 1 } });
}

export async function getActiveBarber(db: Db, id: string) {
  const barber = await db.barber.findFirst({ where: { id, isActive: true } });
  if (!barber) throw new DomainError('BARBER_NOT_AVAILABLE');
  return barber;
}

export async function getActiveService(db: Db, id: string) {
  const service = await db.service.findFirst({ where: { id, isActive: true } });
  if (!service) throw new DomainError('SERVICE_NOT_AVAILABLE');
  return service;
}

export function listActiveBarbers(db: Db) {
  return db.barber.findMany({
    where: { isActive: true },
    orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
  });
}

export function listActiveServices(db: Db) {
  return db.service.findMany({
    where: { isActive: true },
    orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
  });
}
