import type { Readable } from 'node:stream';
import { DateTime } from 'luxon';
import writeExcelFile, { type Row } from 'write-excel-file/node';
import type { getExportData } from '../../domain/reports/reports';
import type { AppointmentSource, AppointmentStatus } from '../../generated/prisma/enums';

const STATUS_TEXT: Record<AppointmentStatus, string> = {
  CONFIRMED: 'Confirmada',
  COMPLETED: 'Completada',
  CANCELLED: 'Cancelada',
  NO_SHOW: 'No se presentó',
};
const SOURCE_TEXT: Record<AppointmentSource, string> = {
  WHATSAPP_WEB: 'WhatsApp',
  ADMIN: 'Manual',
};

const APPOINTMENT_COLUMNS = [
  { title: 'Fecha', width: 12 },
  { title: 'Hora', width: 8 },
  { title: 'Barbero', width: 18 },
  { title: 'Servicio', width: 22 },
  { title: 'Duración (min)', width: 15 },
  { title: 'Precio (COP)', width: 14 },
  { title: 'Estado', width: 16 },
  { title: 'Cliente', width: 24 },
  { title: 'Teléfono', width: 16 },
  { title: 'Origen', width: 11 },
  { title: 'Creada', width: 17 },
];

const MONEY_FORMAT = '"$"#,##0';

// Excel ejecuta como fórmula el texto que empieza por estos caracteres (SEC-52)
export function escapeFormula(text: string): string {
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

// Excel no guarda la zona horaria: se le da la hora local como si fuera UTC
function toExcelDate(date: Date, timezone: string): Date {
  return DateTime.fromJSDate(date, { zone: timezone })
    .setZone('utc', { keepLocalTime: true })
    .toJSDate();
}

function header(titles: string[]): Row {
  return titles.map((value) => ({ value, fontWeight: 'bold' }));
}

export function createAppointmentsWorkbook(
  data: Awaited<ReturnType<typeof getExportData>>,
): Promise<Readable> {
  const { from, to, timezone, appointments, summary } = data;

  const appointmentRows = appointments.map((appointment): Row => {
    const start = toExcelDate(appointment.startsAt, timezone);
    return [
      { value: start, format: 'dd/mm/yyyy' },
      { value: start, format: 'hh:mm' },
      escapeFormula(appointment.barber.name),
      escapeFormula(appointment.serviceName),
      appointment.durationMinutes,
      { value: appointment.priceCop, format: MONEY_FORMAT },
      STATUS_TEXT[appointment.status],
      escapeFormula(appointment.customerName),
      appointment.customer.waId,
      SOURCE_TEXT[appointment.source],
      { value: toExcelDate(appointment.createdAt, timezone), format: 'dd/mm/yyyy hh:mm' },
    ];
  });

  const summaryRows: Row[] = [
    header(['Resumen', `${from} a ${to}`]),
    ['Citas completadas', summary.completedCount],
    ['Citas canceladas', summary.cancelledCount],
    ['No se presentaron', summary.noShowCount],
    ['Próximas confirmadas', summary.confirmedUpcomingCount],
    ['Ingresos (COP)', { value: summary.revenueCop, format: MONEY_FORMAT }],
    ['Ticket medio (COP)', { value: summary.averageTicketCop, format: MONEY_FORMAT }],
    [],
    header(['Barbero', 'Citas completadas', 'Ingresos (COP)']),
    ...summary.byBarber.map((barber): Row => [
      escapeFormula(barber.name),
      barber.completedCount,
      { value: barber.revenueCop, format: MONEY_FORMAT },
    ]),
  ];

  return writeExcelFile([
    {
      sheet: 'Citas',
      data: [header(APPOINTMENT_COLUMNS.map((column) => column.title)), ...appointmentRows],
      columns: APPOINTMENT_COLUMNS.map(({ width }) => ({ width })),
      stickyRowsCount: 1,
      autoFilter: {
        from: { row: 1, column: 1 },
        to: { row: appointmentRows.length + 1, column: APPOINTMENT_COLUMNS.length },
      },
    },
    { sheet: 'Resumen', data: summaryRows, columns: [{ width: 24 }, { width: 24 }, { width: 16 }] },
  ]).toStream();
}
