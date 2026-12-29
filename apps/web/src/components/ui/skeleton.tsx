interface SkeletonProps {
  // Número de bloques grises y clases de cada uno
  count: number;
  className: string;
}

export function Skeleton({ count, className }: SkeletonProps) {
  return (
    <>
      <p role="status" className="sr-only">
        Cargando…
      </p>
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className={`animate-pulse rounded-base bg-surface-muted motion-reduce:animate-none ${className}`}
        />
      ))}
    </>
  );
}
