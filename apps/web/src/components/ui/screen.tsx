import type { ReactNode } from 'react';
import { AppHeader } from './app-header';

interface ScreenProps {
  children: ReactNode;
  // Nota y botones, siempre visibles en la parte inferior
  actions?: ReactNode;
}

export function Screen({ children, actions }: ScreenProps) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-column flex-col overflow-x-clip pt-[env(safe-area-inset-top)]">
      <AppHeader />
      <main className="flex grow animate-step flex-col motion-reduce:animate-none">{children}</main>
      {actions && (
        <div className="sticky bottom-0 flex flex-col gap-3 bg-bg px-page pt-4 pb-[max(34px,env(safe-area-inset-bottom))]">
          {actions}
        </div>
      )}
    </div>
  );
}
