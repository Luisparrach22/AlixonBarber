import { DateTime } from 'luxon';
import { expect, test } from 'vitest';
import { confirmationMessage } from '../../src/domain/booking/confirmation-message';

test('el mensaje de confirmación usa el texto y los formatos de la especificación', () => {
  const message = confirmationMessage({
    customerName: 'Andrés',
    serviceName: 'Corte y barba',
    barberName: 'Mateo',
    start: DateTime.fromISO('2026-12-07T15:30:00Z'),
    priceCop: 65000,
    address: 'Calle 70 #5-21, local 3 · Bogotá',
    timezone: 'America/Bogota',
  });

  expect(message).toBe(
    `✅ ¡Cita confirmada, Andrés!
✂️ Corte y barba con Mateo
📅 lunes 7 de diciembre a las 10:30 a. m.
💰 $65.000
📍 Calle 70 #5-21, local 3 · Bogotá
Si necesitas cambiarla, responde a este mensaje.`,
  );
});
