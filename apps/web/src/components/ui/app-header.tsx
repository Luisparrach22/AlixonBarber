import { Icon } from './icon';
import { Logo } from './logo';

export function AppHeader() {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between px-page">
      <Logo />
      {/* Todavía no tienen función: solo forman parte del diseño */}
      <div className="flex gap-5">
        <Icon name="search" />
        <Icon name="menu" />
      </div>
    </header>
  );
}
