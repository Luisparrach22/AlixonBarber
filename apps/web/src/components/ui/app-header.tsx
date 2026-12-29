import { Icon } from './icon';

export function AppHeader() {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between px-page">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="text-display-m tracking-[-1px] italic">
          BM
        </span>
        <span aria-hidden="true" className="h-6 w-0.5 bg-accent" />
        <span className="text-brand">Barber Mafia</span>
      </div>
      {/* Todavía no tienen función: solo forman parte del diseño */}
      <div className="flex gap-5">
        <Icon name="search" />
        <Icon name="menu" />
      </div>
    </header>
  );
}
