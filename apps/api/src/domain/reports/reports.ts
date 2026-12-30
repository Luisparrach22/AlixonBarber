import type { DateRangeQuery, SummaryQuery, SummaryResponse } from '@barber/shared';
import { Prisma } from '../../generated/prisma/client';
import type { Db } from '../../infra/db';
import { type Clock, localDayBounds } from '../../lib/time';
import { getSettings } from '../catalog/catalog';

interface BarberRow {
  barberId: string;
  name: string;
  completedCount: number;
  cancelledCount: number;
  noShowCount: number;
  confirmedUpcomingCount: number;
  revenueCop: number;
}

// Una sola consulta agregada por barbero. Los totales son la suma de sus filas.
export async function getSummary(
  { db, clock }: { db: Db; clock: Clock },
  { from, to, barberId }: SummaryQuery,
): Promise<SummaryResponse> {
  const { timezone } = await getSettings(db);
  const start = localDayBounds(from, timezone).start.toJSDate();
  const end = localDayBounds(to, timezone).end.toJSDate();
  const now = clock.now().toJSDate();

  const rows = await db.$queryRaw<BarberRow[]>`
    select
      b.id as "barberId",
      b.name,
      (count(*) filter (where a.status = 'COMPLETED'))::int as "completedCount",
      (count(*) filter (where a.status = 'CANCELLED'))::int as "cancelledCount",
      (count(*) filter (where a.status = 'NO_SHOW'))::int as "noShowCount",
      (count(*) filter (where a.status = 'CONFIRMED' and a.starts_at > ${now}::timestamptz))::int
        as "confirmedUpcomingCount",
      coalesce(sum(a.price_cop) filter (where a.status = 'COMPLETED'), 0)::float8 as "revenueCop"
    from appointments a
    join barbers b on b.id = a.barber_id
    where a.starts_at >= ${start}::timestamptz and a.starts_at < ${end}::timestamptz
      ${barberId ? Prisma.sql`and a.barber_id = ${barberId}::uuid` : Prisma.empty}
    group by b.id
    order by b.display_order, b.name
  `;

  const sum = (field: Exclude<keyof BarberRow, 'barberId' | 'name'>) =>
    rows.reduce((total, row) => total + row[field], 0);
  const completedCount = sum('completedCount');
  const revenueCop = sum('revenueCop');

  return {
    completedCount,
    cancelledCount: sum('cancelledCount'),
    noShowCount: sum('noShowCount'),
    confirmedUpcomingCount: sum('confirmedUpcomingCount'),
    revenueCop,
    averageTicketCop: completedCount === 0 ? 0 : Math.round(revenueCop / completedCount),
    byBarber: rows.map((row) => ({
      barberId: row.barberId,
      name: row.name,
      completedCount: row.completedCount,
      revenueCop: row.revenueCop,
    })),
  };
}

// Datos para la exportación a Excel
export async function getExportData(deps: { db: Db; clock: Clock }, range: DateRangeQuery) {
  const { db } = deps;
  const { timezone } = await getSettings(db);
  const appointments = await db.appointment.findMany({
    where: {
      startsAt: {
        gte: localDayBounds(range.from, timezone).start.toJSDate(),
        lt: localDayBounds(range.to, timezone).end.toJSDate(),
      },
    },
    include: { barber: true, customer: true },
    orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
  });
  return { ...range, timezone, appointments, summary: await getSummary(deps, range) };
}
