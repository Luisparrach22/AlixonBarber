import { DateTime } from 'luxon';
import type { Db } from '../../infra/db';
import { type Clock, isoWeekday, localDayBounds, toLocal } from '../../lib/time';
import { getActiveBarber, getActiveService, getSettings } from '../catalog/catalog';
import { DomainError } from '../errors';
import { findBookedRanges, findTimeOff, findWorkingHours } from './availability-repository';
import { computeSlots, type Slot } from './compute-slots';

interface Deps {
  db: Db;
  clock: Clock;
}

interface DaysInput {
  barberId: string;
  serviceId: string;
  // 'YYYY-MM-DD', ambos incluidos
  from: string;
  to: string;
  // El dueño puede dar citas sin la antelación mínima
  skipMinLead?: boolean;
}

async function getSlotSettings(db: Db, skipMinLead = false) {
  const settings = await getSettings(db);
  return skipMinLead ? { ...settings, minLeadMinutes: 0 } : settings;
}

// Las consultas se hacen una vez para todo el rango y después se calcula cada día en memoria
async function getSlotsByDay({ db, clock }: Deps, input: DaysInput) {
  const { barberId, serviceId, from, to } = input;
  const settings = await getSlotSettings(db, input.skipMinLead);
  const maxTo = DateTime.fromISO(from, { zone: 'utc' })
    .plus({ days: settings.horizonDays })
    .toFormat('yyyy-MM-dd');
  if (to < from || to > maxTo) {
    const message = `Debe estar entre "from" y ${settings.horizonDays} días después`;
    throw new DomainError('VALIDATION_ERROR', { issues: [{ path: 'to', message }] });
  }
  await getActiveBarber(db, barberId);
  const service = await getActiveService(db, serviceId);

  const rangeStart = localDayBounds(from, settings.timezone).start;
  const rangeEnd = localDayBounds(to, settings.timezone).end;
  const workingHours = await findWorkingHours(db, barberId);
  const timeOff = await findTimeOff(db, barberId, rangeStart, rangeEnd);
  const booked = await findBookedRanges(db, barberId, rangeStart, rangeEnd);
  const now = clock.now();

  const days: { date: string; slots: Slot[] }[] = [];
  const lastDay = DateTime.fromISO(to, { zone: 'utc' });
  let day = DateTime.fromISO(from, { zone: 'utc' });
  while (day <= lastDay) {
    const date = day.toFormat('yyyy-MM-dd');
    const slots = computeSlots({
      date,
      serviceDurationMin: service.durationMinutes,
      settings,
      workingRanges: workingHours.filter((range) => range.weekday === isoWeekday(date)),
      busy: [...timeOff, ...booked],
      now,
    });
    days.push({ date, slots });
    day = day.plus({ days: 1 });
  }
  return days;
}

export async function getAvailability(
  deps: Deps,
  { date, ...input }: { barberId: string; serviceId: string; date: string; skipMinLead?: boolean },
): Promise<Slot[]> {
  const days = await getSlotsByDay(deps, { ...input, from: date, to: date });
  return days.flatMap((day) => day.slots);
}

export async function getAvailableDays(deps: Deps, input: DaysInput) {
  const days = await getSlotsByDay(deps, input);
  return days.map(({ date, slots }) => ({
    date,
    hasAvailability: slots.some((slot) => slot.available),
  }));
}

// Comprueba horario, ausencias, antelación y horizonte, pero no las otras citas:
// de eso se encarga la restricción appointments_no_overlap al insertar (SLOT_TAKEN)
export async function isSlotOffered(
  { db, clock }: Deps,
  input: {
    barberId: string;
    serviceDurationMin: number;
    start: DateTime;
    skipMinLead?: boolean;
  },
): Promise<boolean> {
  const { barberId, serviceDurationMin, start } = input;
  const settings = await getSlotSettings(db, input.skipMinLead);
  const date = toLocal(start, settings.timezone).toFormat('yyyy-MM-dd');
  const { start: dayStart, end: dayEnd } = localDayBounds(date, settings.timezone);
  const workingHours = await findWorkingHours(db, barberId);

  const slots = computeSlots({
    date,
    serviceDurationMin,
    settings,
    workingRanges: workingHours.filter((range) => range.weekday === isoWeekday(date)),
    busy: await findTimeOff(db, barberId, dayStart, dayEnd),
    now: clock.now(),
  });
  return slots.some((slot) => slot.available && slot.start.toMillis() === start.toMillis());
}
