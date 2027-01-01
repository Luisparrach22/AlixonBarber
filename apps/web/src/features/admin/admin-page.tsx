import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../components/ui/icon';

interface AdminPageProps {
  title: string;
  subtitle?: string;
  back?: { to: string; label: string };
  // Botones junto al título
  actions?: ReactNode;
  children: ReactNode;
}

export function AdminPage({ title, subtitle, back, actions, children }: AdminPageProps) {
  return (
    <div className="flex flex-col gap-4">
      {back && (
        <Link
          to={back.to}
          className="flex min-h-touch items-center gap-1 self-start text-label-s text-accent-text"
        >
          <Icon name="chevron-left" className="size-4" />
          {back.label}
        </Link>
      )}
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-display-l uppercase italic">{title}</h1>
          {subtitle && <p className="mt-1 text-body-s text-ink-muted">{subtitle}</p>}
        </div>
        {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
      </header>
      {children}
    </div>
  );
}
