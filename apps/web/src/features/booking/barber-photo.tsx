interface BarberPhotoProps {
  name: string;
  photoUrl: string | null;
  // La del hero se carga sin esperar
  eager?: boolean;
  // Miniatura: recorta la cara del retrato
  face?: boolean;
  className: string;
}

export function BarberPhoto({
  name,
  photoUrl,
  eager = false,
  face = false,
  className,
}: BarberPhotoProps) {
  if (!photoUrl) {
    return (
      <div
        role="img"
        aria-label={`Foto de ${name}`}
        className={`flex items-center justify-center bg-surface-muted text-display-m text-ink-muted uppercase italic ${className}`}
      >
        {name.charAt(0)}
      </div>
    );
  }
  return (
    <div className={`overflow-hidden ${className}`}>
      <img
        src={photoUrl}
        alt={`Foto de ${name}`}
        loading={eager ? 'eager' : 'lazy'}
        className={`size-full bg-surface-muted object-cover object-top ${face ? 'origin-[50%_9%] scale-240' : ''}`}
      />
    </div>
  );
}
