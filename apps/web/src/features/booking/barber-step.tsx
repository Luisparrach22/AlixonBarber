import { Button } from '../../components/ui/button';
import { RadioOption } from '../../components/ui/radio-option';
import { Screen } from '../../components/ui/screen';
import { whatsappUrl } from '../../lib/whatsapp';
import { BarberHero } from './barber-hero';
import type { Barber, Business } from './queries';

interface BarberStepProps {
  barbers: Barber[];
  selected: Barber;
  business: Business;
  onSelect: (barber: Barber) => void;
  onContinue: () => void;
}

export function BarberStep({ barbers, selected, business, onSelect, onContinue }: BarberStepProps) {
  return (
    <Screen
      actions={
        <div className="flex flex-col gap-2.5">
          <Button onClick={onContinue}>Agendar cita</Button>
          <Button variant="secondary" icon="chat" href={whatsappUrl(business.whatsappNumber)}>
            Ayuda por WhatsApp
          </Button>
        </div>
      }
    >
      <BarberHero barbers={barbers} selected={selected} />
      <div className="flex flex-col gap-4 px-page pt-2">
        <h1 className="text-display-l uppercase italic">Elige tu barbero</h1>
        <div role="radiogroup" aria-label="Barbero" className="grid grid-cols-5 gap-1.5">
          {barbers.map((barber, index) => (
            <RadioOption
              key={barber.id}
              name="barber"
              label={barber.name}
              checked={barber.id === selected.id}
              onSelect={() => onSelect(barber)}
              className="h-14 justify-center bg-surface-muted text-title-number italic"
            >
              {index + 1}
            </RadioOption>
          ))}
        </div>
      </div>
    </Screen>
  );
}
