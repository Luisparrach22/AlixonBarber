interface FiguresProps {
  figures: { label: string; value: string | number }[];
  // Columnas
  className: string;
}

export function Figures({ figures, className }: FiguresProps) {
  return (
    <dl className={`grid gap-1.5 ${className}`}>
      {figures.map(({ label, value }) => (
        <div key={label} className="flex flex-col-reverse justify-end gap-1 bg-surface p-3">
          <dt className="text-caption text-ink-muted">{label}</dt>
          <dd className="text-title-card italic">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
