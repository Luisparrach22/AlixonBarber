import { NavLink, Outlet, useLocation } from 'react-router';
import { Icon, type IconName } from '../../components/ui/icon';
import { Logo } from '../../components/ui/logo';

const SECTIONS: { to: string; label: string; icon: IconName }[] = [
  { to: '/admin', label: 'Agenda', icon: 'calendar' },
  { to: '/admin/equipo', label: 'Equipo', icon: 'users' },
  { to: '/admin/informes', label: 'Informes', icon: 'chart' },
  { to: '/admin/ajustes', label: 'Ajustes', icon: 'settings' },
];

// Barra inferior en móvil y menú lateral en escritorio
export function AdminLayout() {
  const { pathname } = useLocation();
  return (
    <div className="min-h-dvh md:flex">
      <nav
        aria-label="Secciones del panel"
        className="fixed inset-x-0 bottom-0 z-10 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:sticky md:top-0 md:h-dvh md:w-56 md:shrink-0 md:flex-col md:gap-1 md:border-t-0 md:border-r md:p-4"
      >
        <div className="hidden px-3 pt-2 pb-6 md:block">
          <Logo />
        </div>
        {SECTIONS.map(({ to, label, icon }) => {
          // El detalle de una cita también es parte de la agenda
          const isAgenda = to === '/admin' && pathname.startsWith('/admin/citas');
          return (
            <NavLink
              key={to}
              to={to}
              end={to === '/admin'}
              className={({ isActive }) =>
                `flex min-h-14 grow flex-col items-center justify-center gap-1 rounded-base text-caption outline-ink focus-visible:outline-2 focus-visible:-outline-offset-2 md:min-h-touch md:grow-0 md:flex-row md:justify-start md:gap-3 md:px-3 md:text-button-m ${isActive || isAgenda ? 'text-accent-text md:bg-accent-soft md:text-ink' : 'text-ink-muted'}`
              }
            >
              <Icon name={icon} className="size-5.5" />
              {label}
            </NavLink>
          );
        })}
      </nav>
      <main className="mx-auto w-full max-w-column min-w-0 px-page pt-[max(24px,env(safe-area-inset-top))] pb-28 md:max-w-panel md:pt-10 md:pb-10">
        <Outlet />
      </main>
    </div>
  );
}
