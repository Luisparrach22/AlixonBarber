import type { WorkingHours } from '@barber/shared';

export type WorkingRange = WorkingHours['ranges'][number];

// Del 1 (lunes) al 7 (domingo), como en la API
export const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

const shortName = (weekday: number) => (WEEKDAYS[weekday - 1] ?? '').slice(0, 3);

// 540 -> "09:00". El final del día (1440) se escribe "00:00", como en <input type="time">.
export function minutesToTime(minutes: number): string {
  const hour = String(Math.floor(minutes / 60) % 24).padStart(2, '0');
  return `${hour}:${String(minutes % 60).padStart(2, '0')}`;
}

export function timeToMinutes(time: string): number {
  const [hour = 0, minute = 0] = time.split(':').map(Number);
  return hour * 60 + minute;
}

// "Lun a Vie · 09:00 – 19:00, Sáb · 09:00 – 14:00". Junta los días seguidos con el mismo horario.
export function describeSchedule(ranges: WorkingRange[]): string {
  const groups: { first: number; last: number; hours: string }[] = [];
  for (let weekday = 1; weekday <= 7; weekday++) {
    const hours = ranges
      .filter((range) => range.weekday === weekday)
      .map((range) => `${minutesToTime(range.startMinute)} – ${minutesToTime(range.endMinute)}`)
      .join(' y ');
    const previous = groups.at(-1);
    if (!hours) continue;
    if (previous && previous.hours === hours && previous.last === weekday - 1) {
      previous.last = weekday;
    } else {
      groups.push({ first: weekday, last: weekday, hours });
    }
  }
  if (groups.length === 0) return 'Sin horario';
  return groups
    .map(({ first, last, hours }) => {
      const days = first === last ? shortName(first) : `${shortName(first)} a ${shortName(last)}`;
      return `${days} · ${hours}`;
    })
    .join(', ');
}
