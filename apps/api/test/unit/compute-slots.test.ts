import { DateTime } from 'luxon';
import { expect, test } from 'vitest';
import { type AvailabilityInput, computeSlots } from '../../src/domain/availability/compute-slots';
import { toLocal } from '../../src/lib/time';

// Lunes 4 de enero de 2027. En Bogotá son 5 horas menos que en UTC.
const date = '2027-01-04';
const nineToSeven = { startMinute: 9 * 60, endMinute: 19 * 60 };

const defaultSettings = {
  timezone: 'America/Bogota',
  slotMinutes: 15,
  bufferMinutes: 0,
  minLeadMinutes: 60,
  horizonDays: 14,
};

function slotsFor(
  change: Partial<Omit<AvailabilityInput, 'settings'>> & {
    settings?: Partial<AvailabilityInput['settings']>;
  } = {},
) {
  return computeSlots({
    date,
    serviceDurationMin: 60,
    workingRanges: [nineToSeven],
    busy: [],
    now: DateTime.fromISO('2027-01-03T12:00:00Z'),
    ...change,
    settings: { ...defaultSettings, ...change.settings },
  });
}

// Horas locales, por ejemplo '09:15'
function times(slots: ReturnType<typeof computeSlots>, timezone = defaultSettings.timezone) {
  return slots.map((slot) => toLocal(slot.start, timezone).toFormat('HH:mm'));
}

function availableTimes(slots: ReturnType<typeof computeSlots>) {
  return times(slots.filter((slot) => slot.available));
}

function busyRange(start: string, end: string) {
  const zone = defaultSettings.timezone;
  return {
    start: DateTime.fromISO(`${date}T${start}`, { zone }),
    end: DateTime.fromISO(`${date}T${end}`, { zone }),
  };
}

test('1. un día sin horario no tiene horas', () => {
  expect(slotsFor({ workingRanges: [] })).toEqual([]);
});

test('2. un servicio de 105 min empieza como muy tarde a las 17:15', () => {
  const result = times(slotsFor({ serviceDurationMin: 105 }));

  expect(result[0]).toBe('09:00');
  expect(result.at(-1)).toBe('17:15');
});

test('3. una cita de 10:00 a 11:15 tacha las horas que se solapan', () => {
  const slots = slotsFor({ busy: [busyRange('10:00', '11:15')] });
  const unavailable = times(slots.filter((slot) => !slot.available));

  expect(unavailable).toEqual([
    '09:15',
    '09:30',
    '09:45',
    '10:00',
    '10:15',
    '10:30',
    '10:45',
    '11:00',
  ]);
  expect(availableTimes(slots).slice(0, 2)).toEqual(['09:00', '11:15']);
});

test('4. el margen de 10 min se respeta antes y después de una cita', () => {
  // La cita existente es de 11:00 a 12:00 y su margen ya viene incluido
  const slots = slotsFor({
    settings: { bufferMinutes: 10, slotMinutes: 5 },
    busy: [busyRange('11:00', '12:10')],
  });
  const available = availableTimes(slots);

  expect(available).toContain('09:50');
  expect(available).not.toContain('09:55');
  expect(available).not.toContain('12:05');
  expect(available).toContain('12:10');
});

test('5. a las 9:20 con 60 min de antelación la primera hora libre es 10:30', () => {
  const slots = slotsFor({ now: DateTime.fromISO('2027-01-04T14:20:00Z') });

  expect(availableTimes(slots)[0]).toBe('10:30');
  // 9:00 y 9:15 ya pasaron y no aparecen; 9:30 aparece tachada
  expect(slots[0]?.available).toBe(false);
  expect(times(slots)[0]).toBe('09:30');
});

test('6. una ausencia de media jornada solo bloquea esa parte', () => {
  const available = availableTimes(slotsFor({ busy: [busyRange('09:00', '14:00')] }));

  expect(available[0]).toBe('14:00');
  expect(available.at(-1)).toBe('18:00');
});

test('7. un cierre de todo el día bloquea todas las horas', () => {
  const slots = slotsFor({ busy: [busyRange('00:00', '23:59')] });

  expect(slots.length).toBeGreaterThan(0);
  expect(availableTimes(slots)).toEqual([]);
});

test('8. en un turno partido ninguna hora cruza la pausa', () => {
  const result = times(
    slotsFor({
      workingRanges: [
        { startMinute: 15 * 60, endMinute: 19 * 60 },
        { startMinute: 9 * 60, endMinute: 13 * 60 },
      ],
    }),
  );

  expect(result).toContain('12:00');
  expect(result).not.toContain('12:15');
  expect(result).not.toContain('14:45');
  // Ordenadas aunque los tramos lleguen desordenados
  expect(result.indexOf('12:00') + 1).toBe(result.indexOf('15:00'));
});

test('9. fuera del horizonte o en el pasado no hay horas', () => {
  // Hoy es 3 de enero y el horizonte es de 14 días
  expect(slotsFor({ date: '2027-01-17' }).length).toBeGreaterThan(0);
  expect(slotsFor({ date: '2027-01-18' })).toEqual([]);
  expect(slotsFor({ date: '2027-01-02' })).toEqual([]);
});

test('10. el día del cambio de hora las horas locales son correctas', () => {
  // En Madrid, el 28 de marzo de 2027 a las 2:00 pasan a ser las 3:00
  const slots = slotsFor({
    date: '2027-03-28',
    now: DateTime.fromISO('2027-03-27T12:00:00Z'),
    settings: { timezone: 'Europe/Madrid' },
  });

  expect(times(slots, 'Europe/Madrid')[0]).toBe('09:00');
  expect(slots[0]?.start.toISO()).toBe('2027-03-28T07:00:00.000Z');
});
