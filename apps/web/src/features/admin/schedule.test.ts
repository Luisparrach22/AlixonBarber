import { describe, expect, it } from 'vitest';
import { describeSchedule, minutesToTime, timeToMinutes } from './schedule';

const range = (weekday: number, startMinute = 540, endMinute = 1140) => ({
  weekday,
  startMinute,
  endMinute,
});

describe('horario', () => {
  it('convierte los minutos en horas y al revés', () => {
    expect(minutesToTime(545)).toBe('09:05');
    expect(minutesToTime(1440)).toBe('00:00');
    expect(timeToMinutes('09:05')).toBe(545);
  });

  it('junta los días seguidos con el mismo horario', () => {
    expect(describeSchedule([1, 2, 3, 4, 5, 6].map((day) => range(day)))).toBe(
      'Lun a Sáb · 09:00 – 19:00',
    );
    expect(describeSchedule([range(1), range(2), range(6, 540, 840)])).toBe(
      'Lun a Mar · 09:00 – 19:00, Sáb · 09:00 – 14:00',
    );
  });

  it('no junta días separados y admite turnos partidos', () => {
    expect(describeSchedule([range(1), range(3)])).toBe('Lun · 09:00 – 19:00, Mié · 09:00 – 19:00');
    expect(describeSchedule([range(5, 540, 780), range(5, 900, 1140)])).toBe(
      'Vie · 09:00 – 13:00 y 15:00 – 19:00',
    );
    expect(describeSchedule([])).toBe('Sin horario');
  });
});
