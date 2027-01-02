import { Link } from 'react-router';
import { Icon } from '../../components/ui/icon';

export function AddLink({ to, label }: { to: string; label: string }) {
  return (
    <Link
      to={to}
      aria-label={label}
      className="flex size-touch items-center justify-center rounded-base bg-accent outline-ink focus-visible:outline-2"
    >
      <Icon name="plus" />
    </Link>
  );
}
