interface SectionLabelProps {
  children: string;
  accent?: boolean;
}

export function SectionLabel({ children, accent = false }: SectionLabelProps) {
  return (
    <h2
      className={`flex items-center gap-2 text-overline uppercase italic ${accent ? 'text-accent-text' : ''}`}
    >
      <span aria-hidden="true" className="h-0.5 w-4 bg-accent" />
      {children}
    </h2>
  );
}
