import { DateTime } from 'luxon';

// El reloj se pasa por parámetro para poder fijar la fecha en los tests
export interface Clock {
  now(): DateTime;
}

export const systemClock: Clock = {
  now: () => DateTime.utc(),
};

export function toLocal(dt: DateTime, tz: string): DateTime {
  return dt.setZone(tz);
}

// Día del negocio en UTC: de 00:00 a 00:00 del día siguiente, en hora local
export function localDayBounds(date: string, tz: string) {
  const start = DateTime.fromISO(date, { zone: tz });
  return { start: start.toUTC(), end: start.plus({ days: 1 }).toUTC() };
}

// Se fijan la hora y el minuto locales en lugar de sumar minutos: así funciona en los cambios de hora
export function fromLocalMinutes(date: string, minute: number, tz: string): DateTime {
  return DateTime.fromISO(date, { zone: tz })
    .set({ hour: Math.floor(minute / 60), minute: minute % 60 })
    .toUTC();
}

// 1 = lunes, 7 = domingo
export function isoWeekday(date: string): number {
  return DateTime.fromISO(date, { zone: 'utc' }).weekday;
}

export function formatTime12h(dt: DateTime, tz: string): string {
  const local = toLocal(dt, tz);
  return `${local.toFormat('h:mm')} ${local.hour < 12 ? 'a. m.' : 'p. m.'}`;
}
