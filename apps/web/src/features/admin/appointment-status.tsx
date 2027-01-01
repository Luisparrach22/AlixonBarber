import type { AdminAppointment } from '@barber/shared';

type Status = AdminAppointment['status'];

const STATUS: Record<Status, { label: string; className: string }> = {
  CONFIRMED: { label: 'Confirmada', className: 'bg-accent-soft text-accent-text' },
  COMPLETED: { label: 'Completada', className: 'bg-surface-muted text-ink' },
  CANCELLED: { label: 'Cancelada', className: 'bg-bg text-danger' },
  NO_SHOW: { label: 'No se presentó', className: 'bg-bg text-danger' },
};

export function StatusBadge({ status }: { status: Status }) {
  const { label, className } = STATUS[status];
  return (
    <span className={`shrink-0 rounded-badge px-2 py-1 text-caption ${className}`}>{label}</span>
  );
}
