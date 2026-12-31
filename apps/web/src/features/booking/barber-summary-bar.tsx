import { BarberPhoto } from './barber-photo';
import type { Barber } from './queries';

interface BarberSummaryBarProps {
  barber: Barber;
  label: string;
  onChange: () => void;
}

export function BarberSummaryBar({ barber, label, onChange }: BarberSummaryBarProps) {
  return (
    <div className="flex items-center gap-3.5 border-l-3 border-accent bg-surface py-3 pl-3.5">
      <BarberPhoto
        name={barber.name}
        photoUrl={barber.photoUrl}
        face
        className="size-11 shrink-0"
      />
      <div className="min-w-0 grow">
        <p className="mb-0.5 text-caption text-ink-muted">{label}</p>
        <p className="truncate text-display-m uppercase italic">{barber.name}</p>
      </div>
      <button
        type="button"
        aria-label="Cambiar barbero"
        onClick={onChange}
        className="min-h-touch shrink-0 px-4 text-label-s text-accent-text"
      >
        Cambiar
      </button>
    </div>
  );
}
