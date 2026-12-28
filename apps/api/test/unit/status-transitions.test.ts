import { DateTime } from 'luxon';
import { expect, test } from 'vitest';
import { applyStatusChange } from '../../src/domain/booking/status-transitions';

const now = DateTime.fromISO('2027-01-04T15:00:00Z');
const started = { status: 'CONFIRMED', startsAt: new Date('2027-01-04T15:00:00Z') } as const;
const future = { status: 'CONFIRMED', startsAt: new Date('2027-01-04T15:01:00Z') } as const;

const invalid = expect.objectContaining({ code: 'INVALID_STATUS_TRANSITION' });

test('una cita que ya empezó se puede completar o marcar como no presentada', () => {
  expect(applyStatusChange(started, 'COMPLETED', now)).toEqual({
    status: 'COMPLETED',
    completedAt: now.toJSDate(),
  });
  expect(applyStatusChange(started, 'NO_SHOW', now)).toEqual({ status: 'NO_SHOW' });
});

test('una cita futura no se puede completar ni marcar como no presentada', () => {
  expect(() => applyStatusChange(future, 'COMPLETED', now)).toThrow(invalid);
  expect(() => applyStatusChange(future, 'NO_SHOW', now)).toThrow(invalid);
});

test('una cita confirmada siempre se puede cancelar, con motivo opcional', () => {
  expect(applyStatusChange(future, 'CANCELLED', now, 'Viaje')).toEqual({
    status: 'CANCELLED',
    cancelledAt: now.toJSDate(),
    cancelReason: 'Viaje',
  });
  expect(applyStatusChange(started, 'CANCELLED', now)).toMatchObject({ status: 'CANCELLED' });
});

test('desde un estado final no se puede cambiar, ni volver a CONFIRMED', () => {
  for (const status of ['COMPLETED', 'CANCELLED', 'NO_SHOW'] as const) {
    for (const newStatus of ['CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'] as const) {
      expect(() => applyStatusChange({ ...started, status }, newStatus, now)).toThrow(invalid);
    }
  }
  expect(() => applyStatusChange(started, 'CONFIRMED', now)).toThrow(invalid);
});
