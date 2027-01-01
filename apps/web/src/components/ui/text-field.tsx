import { type ComponentProps, useId } from 'react';

interface TextFieldProps extends ComponentProps<'input'> {
  label: string;
  hint?: string;
}

export function TextField({ label, hint, ...inputProps }: TextFieldProps) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-label-s">
        {label}
      </label>
      <input
        id={id}
        aria-describedby={hint && `${id}-hint`}
        className="h-12 w-full min-w-0 rounded-base border border-line bg-surface px-3.5 text-body-m outline-ink focus-visible:outline-2"
        {...inputProps}
      />
      {hint && (
        <p id={`${id}-hint`} className="text-body-s text-ink-muted">
          {hint}
        </p>
      )}
    </div>
  );
}
