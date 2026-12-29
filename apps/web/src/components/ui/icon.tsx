// Iconos de 24 px con trazo de 2 px (docs/02-diseno.md §3)
const PATHS = {
  'arrow-right': 'M4 12H19M13 18L19 12L13 6',
  chat: 'M3 21L4.65 17.2A9 9 0 1 1 8.05 20.1L3 21M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1',
  check: 'M5 12.5L9.5 17L19 7.5',
  clock: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7.5V12L15 14',
  close: 'M6 6L18 18M18 6L6 18',
  'map-pin':
    'M12 21C12 21 19 15.5 19 10A7 7 0 0 0 5 10C5 15.5 12 21 12 21ZM12 7.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5',
  menu: 'M4 7H20M4 12H20M4 17H20',
  pencil: 'M4 20H8L18.5 9.5L14.5 5.5L4 16V20M12.5 7.5L16.5 11.5',
  search:
    'M17.5 11C17.5 14.5899 14.5899 17.5 11 17.5C7.41015 17.5 4.5 14.5899 4.5 11C4.5 7.41015 7.41015 4.5 11 4.5C14.5899 4.5 17.5 7.41015 17.5 11ZM20 20L15.8 15.8',
};

export type IconName = keyof typeof PATHS;

interface IconProps {
  name: IconName;
  className?: string;
  // Grosor en píxeles, sea cual sea el tamaño del icono
  strokeWidth?: number;
}

// Siempre decorativo: el texto accesible lo pone quien lo usa
export function Icon({ name, className = 'size-6', strokeWidth = 2 }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path d={PATHS[name]} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
