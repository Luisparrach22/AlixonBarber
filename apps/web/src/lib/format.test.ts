import { describe, expect, it } from 'vitest';
import {
  addDays,
  endOfMonth,
  formatDuration,
  formatLongDay,
  formatPhone,
  formatPrice,
  formatShortDay,
  formatTime,
  formatTimeWithArticle,
  isMorning,
  normalizePhone,
  startOfWeek,
  toIso,
  toLocalDate,
} from './format';

const BOGOTA = 'America/Bogota';

describe('formatos', () => {
  it('escribe el precio sin espacios ni decimales', () => {
    expect(formatPrice(65000)).toBe('$65.000');
  });

  it.each([
    [45, '45 min'],
    [60, '1 h'],
    [75, '1 h 15 min'],
    [105, '1 h 45 min'],
  ])('escribe %i minutos como "%s"', (minutes, text) => {
    expect(formatDuration(minutes)).toBe(text);
  });

  it('usa la zona del negocio aunque el navegador esté en otra', () => {
    // La configuración de Vitest pone el navegador en Madrid
    expect(new Date('2026-12-07T15:30:00Z').getHours()).toBe(16);
    expect(formatTime('2026-12-07T15:30:00Z', BOGOTA)).toBe('10:30 a. m.');
  });

  it('distingue la mañana de la tarde en los límites', () => {
    expect(formatTime('2026-12-07T05:00:00Z', BOGOTA)).toBe('12:00 a. m.');
    expect(formatTime('2026-12-07T17:00:00Z', BOGOTA)).toBe('12:00 p. m.');
    expect(isMorning('2026-12-07T16:59:00Z', BOGOTA)).toBe(true);
    expect(isMorning('2026-12-07T17:00:00Z', BOGOTA)).toBe(false);
  });

  it('usa el artículo que corresponde a la hora', () => {
    expect(formatTimeWithArticle('2026-12-07T15:30:00Z', BOGOTA)).toBe('las 10:30 a. m.');
    expect(formatTimeWithArticle('2026-12-07T18:00:00Z', BOGOTA)).toBe('la 1:00 p. m.');
    expect(formatTimeWithArticle('2026-12-07T16:00:00Z', BOGOTA)).toBe('las 11:00 a. m.');
  });

  it('calcula el día local, no el de UTC', () => {
    expect(toLocalDate('2026-12-08T03:00:00Z', BOGOTA)).toBe('2026-12-07');
  });

  it('escribe los días', () => {
    expect(formatShortDay('2026-12-09')).toEqual({ weekday: 'MIÉ', day: '9' });
    expect(formatLongDay('2026-12-07')).toBe('lunes 7 de diciembre');
  });

  it('encuentra el lunes de la semana, también en domingo y al cambiar de año', () => {
    expect(startOfWeek('2027-01-04')).toBe('2027-01-04');
    expect(startOfWeek('2027-01-10')).toBe('2027-01-04');
    expect(startOfWeek('2027-01-01')).toBe('2026-12-28');
  });

  it('separa las cifras de los móviles de Colombia', () => {
    expect(formatPhone('573001234567')).toBe('+57 300 123 4567');
    expect(formatPhone('34600111222')).toBe('+34600111222');
  });

  it.each([
    ['300 123 4567', '573001234567'],
    ['+57 300-123-4567', '573001234567'],
    ['0034 600 111 222', '34600111222'],
    ['123', '123'],
  ])('guarda el teléfono "%s" como %s', (text, waId) => {
    expect(normalizePhone(text)).toBe(waId);
  });

  it('convierte la hora del negocio a UTC', () => {
    expect(toIso('2027-01-04', '09:30', BOGOTA)).toBe('2027-01-04T14:30:00.000Z');
    expect(toIso('2027-01-04', '00:00', BOGOTA)).toBe('2027-01-04T05:00:00.000Z');
    expect(toIso('2027-07-01', '09:00', 'Europe/Madrid')).toBe('2027-07-01T07:00:00.000Z');
  });

  it('calcula el último día del mes', () => {
    expect(endOfMonth('2027-01-31')).toBe('2027-01-31');
    expect(endOfMonth('2027-02-01')).toBe('2027-02-28');
    expect(endOfMonth('2028-02-10')).toBe('2028-02-29');
    expect(endOfMonth('2027-12-05')).toBe('2027-12-31');
  });

  it('suma días al cambiar de año', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
  });
});
