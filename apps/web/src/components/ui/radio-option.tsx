import type { ReactNode } from 'react';

interface RadioOptionProps {
  // El mismo para todas las opciones del grupo
  name: string;
  label: string;
  checked: boolean;
  disabled?: boolean;
  onSelect: () => void;
  className: string;
  children: ReactNode;
}

// Un radio nativo invisible dentro de su etiqueta: el navegador se encarga del teclado y del rol
export function RadioOption({
  name,
  label,
  checked,
  disabled = false,
  onSelect,
  className,
  children,
}: RadioOptionProps) {
  return (
    <label
      className={`relative flex items-center rounded-base outline-ink transition duration-150 not-has-disabled:cursor-pointer has-checked:bg-accent-soft has-checked:inset-ring-[1.5px] has-checked:inset-ring-accent has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 motion-reduce:transition-none ${className}`}
    >
      <input
        type="radio"
        name={name}
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={onSelect}
        className="absolute inset-0 cursor-[inherit] opacity-0"
      />
      {children}
    </label>
  );
}
