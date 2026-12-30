import { DateTime } from 'luxon';
import { expect, test } from 'vitest';
import {
  formatTime12h,
  atLocalMinute,
  isoWeekday,
  localDayBounds,
  systemClock,
} from '../../src/lib/time';

const bogota = 'America/Bogota';

test('el reloj del sistema devuelve la hora actual en UTC', () => {
  const now = systemClock.now();

  expect(now.zoneName).toBe('UTC');
  expect(Math.abs(now.toMillis() - Date.now())).toBeLessThan(1000);
});

test('el día del negocio va de medianoche a medianoche en hora local', () => {
  const { start, end } = localDayBounds('2027-01-04', bogota);

  expect(start.toISO()).toBe('2027-01-04T05:00:00.000Z');
  expect(end.toISO()).toBe('2027-01-05T05:00:00.000Z');
});

test('el día del cambio de hora dura 23 horas', () => {
  const { start, end } = localDayBounds('2027-03-28', 'Europe/Madrid');

  expect(end.diff(start).as('hours')).toBe(23);
});

test('convierte un minuto del día local a UTC', () => {
  expect(atLocalMinute(DateTime.fromISO('2027-01-04', { zone: bogota }), 630).toISO()).toBe(
    '2027-01-04T15:30:00.000Z',
  );
});

test('el día de la semana empieza en lunes = 1', () => {
  expect(isoWeekday('2027-01-04')).toBe(1);
  expect(isoWeekday('2027-01-10')).toBe(7);
});

test('formatea la hora en 12 h con la zona del negocio', () => {
  const format = (iso: string) => formatTime12h(DateTime.fromISO(iso), bogota);

  expect(format('2027-01-04T15:30:00Z')).toBe('10:30 a. m.');
  expect(format('2027-01-04T17:00:00Z')).toBe('12:00 p. m.');
  expect(format('2027-01-04T05:05:00Z')).toBe('12:05 a. m.');
});
