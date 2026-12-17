export type AppMode = 'demo' | 'production';

export const DEMO_BANNER_TEXT =
  'DEMO - NOT FOR REAL USE · Dummy data and sample rates only';

export const SAMPLE_RATES_NOTICE =
  'SAMPLE RATES - NOT VERIFIED · Estimate - verify on the official portal';

export type NavSectionId =
  | 'dashboard'
  | 'transactions'
  | 'customers'
  | 'properties'
  | 'documents'
  | 'calculator'
  | 'reports'
  | 'import'
  | 'settings';

export interface NavItem {
  id: NavSectionId;
  label: string;
  description: string;
  demoEnabled: boolean;
}

export const NAVIGATION_ITEMS: readonly NavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    description: 'Office workload overview and quick actions',
    demoEnabled: true,
  },
  {
    id: 'transactions',
    label: 'Transactions',
    description: 'All deed categories, drafts, approvals, and CRN tracking',
    demoEnabled: true,
  },
  {
    id: 'customers',
    label: 'Customers',
    description: 'Buyers, sellers, witnesses, and party records',
    demoEnabled: true,
  },
  {
    id: 'properties',
    label: 'Properties',
    description: 'Plot, house, flat, agricultural, and commercial records',
    demoEnabled: true,
  },
  {
    id: 'documents',
    label: 'Documents',
    description: 'Generated DOCX/PDF drafts, templates, and external edits',
    demoEnabled: true,
  },
  {
    id: 'calculator',
    label: 'Fee Calculator',
    description: 'Valuation, Stamp, TSD, RF, Surcharge, CSI, and SI breakdown',
    demoEnabled: true,
  },
  {
    id: 'reports',
    label: 'Reports',
    description: 'Daily, monthly, yearly, and financial summary exports',
    demoEnabled: true,
  },
  {
    id: 'import',
    label: 'Legacy Import',
    description: 'Import CSV records from existing software with backup',
    demoEnabled: true,
  },
  {
    id: 'settings',
    label: 'Settings',
    description: 'Backup & restore, rules, categories, users, and audit log',
    demoEnabled: true,
  },
] as const;

export const PAPER_SIZES = ['A4', 'Legal'] as const;
export type PaperSize = (typeof PAPER_SIZES)[number];

export const DEED_CATEGORIES = [
  'Sale Deed',
  'Mortgage',
  'Lease',
  'Lease Deed (Sr. Citizen)',
  'Freehold',
  'Power of Attorney',
  'Will',
  'Release Deed',
  'Correction Deed',
  'True Copy',
  'Gift Deed',
  'Other',
] as const;

export type DeedCategory = (typeof DEED_CATEGORIES)[number];
