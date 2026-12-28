import type { DateTime } from 'luxon';
import { fromLocalMinutes, toLocal } from '../../lib/time';

export interface BusyRange {
  start: DateTime;
  end: DateTime;
}

export interface AvailabilityInput {
  // 'YYYY-MM-DD' en hora local del negocio
  date: string;
  serviceDurationMin: number;
  settings: {
    timezone: string;
    slotMinutes: number;
    bufferMinutes: number;
    minLeadMinutes: number;
    horizonDays: number;
  };
  // Tramos del barbero para ese día de la semana
  workingRanges: { startMinute: number; endMinute: number }[];
  // Citas confirmadas (con su margen incluido) y ausencias
  busy: BusyRange[];
  now: DateTime;
}

export interface Slot {
  start: DateTime;
  available: boolean;
}

// Algoritmo de docs/05-backend.md §2. No accede a la base de datos.
export function computeSlots(input: AvailabilityInput): Slot[] {
  const { date, serviceDurationMin, settings, workingRanges, busy, now } = input;

  const today = toLocal(now, settings.timezone);
  const lastDay = today.plus({ days: settings.horizonDays });
  // Las fechas 'YYYY-MM-DD' se pueden comparar como texto
  if (date < today.toFormat('yyyy-MM-dd') || date > lastDay.toFormat('yyyy-MM-dd')) return [];

  const earliestStart = now.plus({ minutes: settings.minLeadMinutes });
  const slots: Slot[] = [];

  for (const range of workingRanges) {
    const lastMinute = range.endMinute - serviceDurationMin;

    for (let minute = range.startMinute; minute <= lastMinute; minute += settings.slotMinutes) {
      const start = fromLocalMinutes(date, minute, settings.timezone);
      // Las horas que ya pasaron no se muestran, ni siquiera tachadas
      if (start < now) continue;

      const blockedUntil = start.plus({ minutes: serviceDurationMin + settings.bufferMinutes });
      const isBusy = busy.some((item) => start < item.end && item.start < blockedUntil);
      slots.push({ start, available: start >= earliestStart && !isBusy });
    }
  }

  return slots.sort((a, b) => a.start.toMillis() - b.start.toMillis());
}
