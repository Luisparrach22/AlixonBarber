import type { DateTime } from 'luxon';
import { formatTime12h, toLocal } from '../../lib/time';

interface ConfirmationData {
  customerName: string;
  serviceName: string;
  barberName: string;
  start: DateTime;
  priceCop: number;
  address: string;
  timezone: string;
}

// Texto BOOKING_CONFIRMATION de docs/05-backend.md §6
export function confirmationMessage(data: ConfirmationData): string {
  const day = toLocal(data.start, data.timezone).setLocale('es').toFormat("cccc d 'de' LLLL");

  return [
    `✅ ¡Cita confirmada, ${data.customerName}!`,
    `✂️ ${data.serviceName} con ${data.barberName}`,
    `📅 ${day} a las ${formatTime12h(data.start, data.timezone)}`,
    `💰 $${data.priceCop.toLocaleString('es-CO')}`,
    `📍 ${data.address}`,
    'Si necesitas cambiarla, responde a este mensaje.',
  ].join('\n');
}
