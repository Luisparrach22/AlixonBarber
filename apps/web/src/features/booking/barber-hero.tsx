import { BarberPhoto } from './barber-photo';
import type { Barber } from './queries';

interface BarberHeroProps {
  barbers: Barber[];
  selected: Barber;
}

export function BarberHero({ barbers, selected }: BarberHeroProps) {
  return (
    // La altura baja en pantallas pequeñas para que los números sigan a la vista
    <div className="@container-size relative h-[min(480px,calc(100dvh-352px))] min-h-72 shrink-0">
      <BarberPhoto
        name={selected.name}
        photoUrl={selected.photoUrl}
        eager
        className="absolute inset-y-0 right-0 left-30 h-full w-[calc(100%-120px)] mask-l-from-65% mask-l-to-100% mask-b-from-70%"
      />
      <div aria-hidden="true" className="absolute top-7 left-page flex flex-col gap-[5cqh]">
        {barbers.map((barber) => (
          <span
            key={barber.id}
            className={`size-4.5 rounded-base border-[1.5px] border-accent ${barber.id === selected.id ? 'bg-accent' : ''}`}
          />
        ))}
      </div>
      <p
        aria-hidden="true"
        className="absolute bottom-18 left-14 rotate-180 text-display-vertical whitespace-nowrap uppercase italic [writing-mode:vertical-rl]"
        // Los nombres largos encogen: cada letra ocupa unos 0,76 em y hay que dejar sitio arriba y abajo
        style={{
          fontSize: `min(var(--text-display-vertical), calc((100cqh - 100px) / ${selected.name.length * 0.76}))`,
        }}
      >
        {selected.name}
      </p>
      <div className="absolute bottom-1.5 left-page">
        <div className="mb-2 h-0.5 w-6 bg-accent" />
        <p className="text-body-s italic">
          Barbero
          <br />
          profesional
        </p>
      </div>
    </div>
  );
}
