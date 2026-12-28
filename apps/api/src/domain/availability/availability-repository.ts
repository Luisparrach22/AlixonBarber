import { DateTime } from 'luxon';
import type { Db } from '../../infra/db';
import type { BusyRange } from './compute-slots';

export function findWorkingHours(db: Db, barberId: string) {
  return db.workingHours.findMany({ where: { barberId } });
}

// Ausencias del barbero y cierres de todo el local (barberId null) que tocan el rango
export async function findTimeOff(
  db: Db,
  barberId: string,
  from: DateTime,
  to: DateTime,
): Promise<BusyRange[]> {
  const rows = await db.timeOff.findMany({
    where: {
      OR: [{ barberId }, { barberId: null }],
      startsAt: { lt: to.toJSDate() },
      endsAt: { gt: from.toJSDate() },
    },
  });
  return rows.map((row) => ({
    start: DateTime.fromJSDate(row.startsAt),
    end: DateTime.fromJSDate(row.endsAt),
  }));
}

export async function findBookedRanges(
  db: Db,
  barberId: string,
  from: DateTime,
  to: DateTime,
): Promise<BusyRange[]> {
  const rows = await db.appointment.findMany({
    where: {
      barberId,
      status: 'CONFIRMED',
      startsAt: { lt: to.toJSDate() },
      blockedUntil: { gt: from.toJSDate() },
    },
    select: { startsAt: true, blockedUntil: true },
  });
  return rows.map((row) => ({
    start: DateTime.fromJSDate(row.startsAt),
    end: DateTime.fromJSDate(row.blockedUntil),
  }));
}
