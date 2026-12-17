import type { ReactNode } from 'react';

type BadgeTone = 'neutral' | 'blue' | 'green' | 'amber' | 'rose' | 'teal';

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'border-slate-200 bg-slate-100 text-slate-800',
  blue: 'border-blue-200 bg-blue-50 text-semantic-info',
  green: 'border-emerald-200 bg-emerald-50 text-semantic-success',
  amber: 'border-amber-300 bg-amber-50 text-semantic-warning',
  rose: 'border-red-200 bg-red-50 text-semantic-danger',
  teal: 'border-teal-200 bg-brand-50 text-brand-700',
};

export function Badge({
  tone = 'neutral',
  children,
}: {
  tone?: BadgeTone;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[13px] font-semibold ${TONE_CLASSES[tone]}`}
    >
      {children}
    </span>
  );
}
