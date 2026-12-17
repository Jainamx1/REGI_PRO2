import { Layers } from 'lucide-react';

interface ModulePendingPageProps {
  title: string;
  milestoneLabel: string;
  summary: string;
}

export function ModulePendingPage({
  title,
  milestoneLabel,
  summary,
}: ModulePendingPageProps) {
  return (
    <div className="mx-auto max-w-3xl">
      <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="rounded-md bg-slate-100 p-2 text-slate-700">
            <Layers className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <span className="inline-block rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
              {milestoneLabel}
            </span>
            <h2 className="mt-2 text-base font-semibold text-slate-900">{title}</h2>
            <p className="mt-1 text-sm text-slate-600">{summary}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
