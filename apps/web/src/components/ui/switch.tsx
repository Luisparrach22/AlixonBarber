interface SwitchProps {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}

export function Switch({ label, checked, disabled, onChange }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex h-touch w-13 shrink-0 items-center rounded-base outline-ink focus-visible:outline-2"
    >
      <span
        className={`flex h-7 w-full rounded-full p-0.5 transition-colors duration-150 motion-reduce:transition-none ${checked ? 'justify-end bg-accent' : 'bg-ink-muted'}`}
      >
        <span className="size-6 rounded-full bg-surface" />
      </span>
    </button>
  );
}
