/**
 * Section 3: Keep TWO separate status fields. Never combine them.
 */
export const INTERNAL_STATUSES = [
  'Draft',
  'Information Pending',
  'Ready for Review',
  'Approved',
  'Documents Generated',
  'On Hold',
  'Closed',
  'Cancelled',
] as const;

export type InternalStatus = (typeof INTERNAL_STATUSES)[number];

export const GOVT_STATUSES = [
  'Not Submitted',
  'Submitted Externally',
  'Under Process',
  'Objection Raised',
  'Registered',
  'Rejected',
] as const;

export type GovtStatus = (typeof GOVT_STATUSES)[number];
