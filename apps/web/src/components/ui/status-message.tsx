import type { ReactNode } from 'react';
import { Icon, type IconName } from './icon';

interface StatusMessageProps {
  icon: IconName;
  title: string;
  children: ReactNode;
}

// Insignia oscura, título y explicación: pantallas E1, E2 y errores de carga
export function StatusMessage({ icon, title, children }: StatusMessageProps) {
  return (
    <div className="flex flex-col items-center gap-5 px-page pt-24 text-center">
      <div className="flex size-24 items-center justify-center rounded-badge bg-dark text-accent">
        <Icon name={icon} className="size-11" strokeWidth={3} />
      </div>
      <h1 className="text-display-xl uppercase italic">{title}</h1>
      <p className="text-body-m text-ink-muted">{children}</p>
    </div>
  );
}
