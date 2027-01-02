import { type ComponentProps, useId } from 'react';

interface SelectFieldProps extends ComponentProps<'select'> {
  label: string;
}

// Las opciones van como <option> dentro del componente
export function SelectField({ label, ...selectProps }: SelectFieldProps) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-label-s">
        {label}
      </label>
      <select
        id={id}
        className="h-12 w-full min-w-0 rounded-base border border-line bg-surface px-3 text-body-m outline-ink focus-visible:outline-2"
        {...selectProps}
      />
    </div>
  );
}
