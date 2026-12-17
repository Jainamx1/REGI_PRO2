import { AlertTriangle } from 'lucide-react';
import { DEMO_BANNER_TEXT } from '@shared/constants/app';

interface DemoBannerProps {
  mode: 'demo' | 'production';
}

export function DemoBanner({ mode }: DemoBannerProps) {
  if (mode !== 'demo') return null;

  return (
    <div
      role="status"
      aria-label="Demo mode notice"
      className="flex items-center justify-center gap-2 border-b border-amber-300 bg-saffron-soft px-4 py-1.5 text-[13px] font-semibold text-saffron-text"
    >
      <AlertTriangle className="h-4 w-4 shrink-0 text-semantic-warning" aria-hidden="true" />
      <span>{DEMO_BANNER_TEXT}</span>
    </div>
  );
}
