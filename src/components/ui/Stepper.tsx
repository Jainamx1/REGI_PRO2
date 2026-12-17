import { Check } from 'lucide-react';

export interface StepItem {
  id: number;
  label: string;
}

interface StepperProps {
  steps: readonly StepItem[];
  currentStep: number;
  onSelectStep?: (stepId: number) => void;
}

export function Stepper({ steps, currentStep, onSelectStep }: StepperProps) {
  return (
    <nav aria-label="Transaction progress" className="w-full overflow-x-auto pb-1">
      <ol className="flex min-w-max items-center gap-1.5">
        {steps.map((step, index) => {
          const isCurrent = step.id === currentStep;
          const isCompleted = step.id < currentStep;
          const clickable = Boolean(onSelectStep);

          return (
            <li key={step.id} className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!clickable}
                onClick={() => onSelectStep?.(step.id)}
                aria-current={isCurrent ? 'step' : undefined}
                className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[13px] font-medium transition-colors ${
                  isCurrent
                    ? 'border-brand-600 bg-brand-600 text-white shadow-sm'
                    : isCompleted
                    ? 'border-teal-200 bg-brand-50 text-brand-700 hover:bg-brand-100'
                    : 'border-borderSoft bg-white text-ink-secondary hover:bg-slate-50'
                }`}
              >
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-xs font-semibold ${
                    isCurrent
                      ? 'bg-saffron text-slate-950'
                      : isCompleted
                      ? 'bg-brand-600 text-white'
                      : 'bg-slate-200 text-ink-secondary'
                  }`}
                >
                  {isCompleted ? <Check className="h-3 w-3" /> : step.id}
                </span>
                <span className="whitespace-nowrap">{step.label}</span>
              </button>
              {index < steps.length - 1 && (
                <span className="h-px w-3 bg-borderSoft" aria-hidden="true" />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
