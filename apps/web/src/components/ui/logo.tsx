export function Logo() {
  return (
    <div className="flex items-center gap-3">
      <span aria-hidden="true" className="text-display-m tracking-[-1px] italic">
        BM
      </span>
      <span aria-hidden="true" className="h-6 w-0.5 bg-accent" />
      <span className="text-brand">Barber Mafia</span>
    </div>
  );
}
