// Formatos de docs/02-diseno.md §5. Las horas usan siempre la zona del negocio, no la del móvil.

export function formatPrice(priceCop: number): string {
  const price = new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(priceCop);
  // Intl separa el símbolo con un espacio: "$ 65.000"
  return price.replace(/\s/g, '');
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

// Hora en 24 h, por ejemplo { hour: 14, minute: '05' }
function localTime(iso: string, timeZone: string) {
  const text = new Intl.DateTimeFormat('es', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
  const [hour = '', minute = ''] = text.split(':');
  return { hour: Number(hour), minute };
}

export function isMorning(iso: string, timeZone: string): boolean {
  return localTime(iso, timeZone).hour < 12;
}

// "10:30"
export function formatHour(iso: string, timeZone: string): string {
  const { hour, minute } = localTime(iso, timeZone);
  return `${hour % 12 || 12}:${minute}`;
}

// "a. m." o "p. m."
export function formatPeriod(iso: string, timeZone: string): string {
  return isMorning(iso, timeZone) ? 'a. m.' : 'p. m.';
}

export function formatTime(iso: string, timeZone: string): string {
  return `${formatHour(iso, timeZone)} ${formatPeriod(iso, timeZone)}`;
}

// "las 10:30 a. m." o "la 1:00 p. m."
export function formatTimeWithArticle(iso: string, timeZone: string): string {
  const article = localTime(iso, timeZone).hour % 12 === 1 ? 'la' : 'las';
  return `${article} ${formatTime(iso, timeZone)}`;
}

// Fecha local del negocio en formato 'YYYY-MM-DD'
export function toLocalDate(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

export function addDays(date: string, days: number): string {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

// Lunes de la semana de esa fecha
export function startOfWeek(date: string): string {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  // getUTCDay empieza en domingo (0)
  return addDays(date, -((weekday + 6) % 7));
}

// Último día del mes de esa fecha
export function endOfMonth(date: string): string {
  // 31 días después del día 1 siempre es el mes siguiente
  const nextMonth = addDays(`${date.slice(0, 7)}-01`, 31).slice(0, 7);
  return addDays(`${nextMonth}-01`, -1);
}

// Las fechas sin hora se leen y se escriben en UTC para que no cambien de día
function formatDatePart(date: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('es', { ...options, timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  );
}

// { weekday: 'LUN', day: '7' }
export function formatShortDay(date: string) {
  return {
    weekday: formatDatePart(date, { weekday: 'short' }).replace('.', '').toUpperCase(),
    day: String(Number(date.slice(8))),
  };
}

export function formatMonth(date: string): string {
  return formatDatePart(date, { month: 'long' });
}

// "lunes 7 de diciembre"
export function formatLongDay(date: string): string {
  const { day } = formatShortDay(date);
  return `${formatDatePart(date, { weekday: 'long' })} ${day} de ${formatMonth(date)}`;
}

// "lunes 4 de enero" o "lunes 4 de enero al viernes 8 de enero"
export function formatDateRange(from: string, to: string): string {
  return from === to ? formatLongDay(from) : `${formatLongDay(from)} al ${formatLongDay(to)}`;
}

// "Lunes 7 de diciembre"
export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// "+57 300 123 4567" si es un móvil de Colombia; si no, "+34600111222"
export function formatPhone(waId: string): string {
  return `+${waId.replace(/^57(\d{3})(\d{3})(\d{4})$/, '57 $1 $2 $3')}`;
}

// Teléfono como lo guarda WhatsApp: solo cifras y con prefijo. Con 10 cifras es de Colombia.
export function normalizePhone(text: string): string {
  const digits = text.replace(/\D/g, '').replace(/^00/, '');
  return digits.length === 10 ? `57${digits}` : digits;
}

// Fecha y hora locales del negocio ('2027-01-04' y '09:30') en UTC
export function toIso(date: string, time: string, timeZone: string): string {
  const asUtc = Date.parse(`${date}T${time}:00Z`);
  // Diferencia entre la hora local y UTC en ese momento. El formato sueco es "2027-01-04 09:30:00".
  const local = new Date(asUtc).toLocaleString('sv', { timeZone }).replace(' ', 'T');
  const offset = Date.parse(`${local}Z`) - asUtc;
  return new Date(asUtc - offset).toISOString();
}
