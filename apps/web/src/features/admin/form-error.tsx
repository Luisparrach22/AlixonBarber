export function FormError({ children }: { children: string }) {
  return (
    <p role="alert" className="text-body-s text-danger">
      {children}
    </p>
  );
}
