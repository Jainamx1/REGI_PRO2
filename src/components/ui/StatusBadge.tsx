import type { GovtStatus, InternalStatus } from '@shared/constants/status';
import { Badge } from './Badge';

export function StatusBadge({
  domain,
  status,
  invalidated = false,
}: {
  domain: 'internal' | 'government';
  status: InternalStatus | GovtStatus | string;
  invalidated?: boolean;
}) {
  if (invalidated && status === 'Approved') {
    return (
      <Badge tone="rose">
        <span className="h-1.5 w-1.5 rounded-full bg-semantic-danger" />
        Re-approval Needed
      </Badge>
    );
  }

  let tone: 'neutral' | 'blue' | 'green' | 'amber' | 'rose' | 'teal' = 'neutral';
  if (domain === 'internal') {
    if (status === 'Approved' || status === 'Closed') tone = 'green';
    else if (status === 'Documents Generated') tone = 'teal';
    else if (status === 'Ready for Review') tone = 'blue';
    else if (status === 'Information Pending' || status === 'On Hold') tone = 'amber';
    else if (status === 'Cancelled') tone = 'rose';
  } else {
    if (status === 'Registered') tone = 'green';
    else if (status === 'Submitted Externally' || status === 'Under Process') tone = 'blue';
    else if (status === 'Objection Raised') tone = 'amber';
    else if (status === 'Rejected') tone = 'rose';
  }

  const dotColor =
    tone === 'green'
      ? 'bg-semantic-success'
      : tone === 'teal'
      ? 'bg-brand-600'
      : tone === 'blue'
      ? 'bg-semantic-info'
      : tone === 'amber'
      ? 'bg-semantic-warning'
      : tone === 'rose'
      ? 'bg-semantic-danger'
      : 'bg-slate-500';

  return (
    <Badge tone={tone}>
      <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} aria-hidden="true" />
      <span>{status}</span>
    </Badge>
  );
}
