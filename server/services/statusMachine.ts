import type { GovtStatus, InternalStatus } from '../../shared/constants/status';
import { DomainError } from './customerService';

const INTERNAL_ORDER: Record<InternalStatus, number> = {
  Draft: 1,
  'Information Pending': 2,
  'Ready for Review': 3,
  Approved: 4,
  'Documents Generated': 5,
  Closed: 6,
  'On Hold': 0,
  Cancelled: 0,
};

const ALLOWED_INTERNAL_TRANSITIONS: Record<InternalStatus, InternalStatus[]> = {
  Draft: ['Information Pending', 'Ready for Review', 'On Hold', 'Cancelled'],
  'Information Pending': ['Draft', 'Ready for Review', 'On Hold', 'Cancelled'],
  'Ready for Review': [
    'Approved',
    'Draft',
    'Information Pending',
    'On Hold',
    'Cancelled',
  ],
  Approved: [
    'Documents Generated',
    'Draft',
    'Ready for Review',
    'On Hold',
    'Cancelled',
  ],
  'Documents Generated': [
    'Closed',
    'Approved',
    'Draft',
    'On Hold',
    'Cancelled',
  ],
  'On Hold': [
    'Draft',
    'Information Pending',
    'Ready for Review',
    'Approved',
    'Cancelled',
  ],
  Closed: ['Documents Generated'],
  Cancelled: ['Draft'],
};

const ALLOWED_GOVT_TRANSITIONS: Record<GovtStatus, GovtStatus[]> = {
  'Not Submitted': ['Submitted Externally'],
  'Submitted Externally': [
    'Under Process',
    'Objection Raised',
    'Registered',
    'Rejected',
  ],
  'Under Process': [
    'Objection Raised',
    'Registered',
    'Rejected',
    'Submitted Externally',
  ],
  'Objection Raised': [
    'Submitted Externally',
    'Under Process',
    'Registered',
    'Rejected',
  ],
  Registered: [],
  Rejected: ['Submitted Externally'],
};

export function validateInternalTransition(
  fromStatus: InternalStatus,
  toStatus: InternalStatus,
  reason?: string
): { isBackward: boolean } {
  if (fromStatus === toStatus) {
    return { isBackward: false };
  }

  const allowed = ALLOWED_INTERNAL_TRANSITIONS[fromStatus] ?? [];
  if (!allowed.includes(toStatus)) {
    throw new DomainError(
      `Cannot move internal status from "${fromStatus}" to "${toStatus}"`,
      400
    );
  }

  const fromRank = INTERNAL_ORDER[fromStatus];
  const toRank = INTERNAL_ORDER[toStatus];
  const isBackward =
    (fromRank > 0 && toRank > 0 && toRank < fromRank) ||
    fromStatus === 'Closed' ||
    fromStatus === 'Cancelled';

  if (isBackward && (!reason || reason.trim().length < 3)) {
    throw new DomainError(
      `Moving internal status backwards from "${fromStatus}" to "${toStatus}" requires a reason.`,
      400
    );
  }

  return { isBackward };
}

export function validateGovtTransition(
  fromStatus: GovtStatus,
  toStatus: GovtStatus,
  crnNumber: string,
  submittedAt: string | null | undefined,
  confirmExternalSubmission?: boolean
): void {
  if (fromStatus !== toStatus) {
    const allowed = ALLOWED_GOVT_TRANSITIONS[fromStatus] ?? [];
    if (!allowed.includes(toStatus)) {
      throw new DomainError(
        `Cannot move government status from "${fromStatus}" to "${toStatus}"`,
        400
      );
    }
  }

  if (toStatus === 'Submitted Externally') {
    if (!confirmExternalSubmission) {
      throw new DomainError(
        'Please confirm that this transaction was submitted manually on the external portal.',
        400
      );
    }
    if (!crnNumber.trim()) {
      throw new DomainError(
        'CRN or application reference number is required when marking Submitted Externally.',
        400
      );
    }
  }

  if (toStatus === 'Registered') {
    if (!crnNumber.trim() || !submittedAt || !submittedAt.trim()) {
      throw new DomainError(
        'Recording "Registered" status requires both a CRN/reference number and submission date.',
        400
      );
    }
  }
}
