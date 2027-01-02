import { Button } from '../../components/ui/button';
import { errorMessage } from './error-message';
import { FormError } from './form-error';

interface SaveButtonProps {
  children: string;
  disabled?: boolean;
  // El resultado de useMutation
  mutation: { error: unknown; isError: boolean; isSuccess: boolean; isPending: boolean };
}

// Botón de un formulario con el resultado de guardar encima
export function SaveButton({ children, disabled, mutation }: SaveButtonProps) {
  return (
    <div className="flex flex-col gap-3">
      {mutation.isError && <FormError>{errorMessage(mutation.error)}</FormError>}
      {mutation.isSuccess && (
        <p role="status" className="text-body-s text-ink-muted">
          Cambios guardados.
        </p>
      )}
      <Button type="submit" disabled={disabled} loading={mutation.isPending}>
        {children}
      </Button>
    </div>
  );
}
