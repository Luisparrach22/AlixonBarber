export function StepProgress({ step }: { step: 2 | 3 | 4 }) {
  return (
    <div className="flex items-center gap-3.5">
      <p className="text-overline uppercase italic">Paso {step}/4</p>
      <div aria-hidden="true" className="flex grow gap-1.5">
        {[1, 2, 3, 4].map((segment) => (
          <div key={segment} className={`h-1 grow ${segment <= step ? 'bg-accent' : 'bg-line'}`} />
        ))}
      </div>
    </div>
  );
}
