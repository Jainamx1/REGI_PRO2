import { z } from 'zod';
import { DEED_CATEGORIES } from '../constants/app';
import { GOVT_STATUSES, INTERNAL_STATUSES } from '../constants/status';

export const AREA_UNITS = ['Sq. Ft.', 'Sq. M.', 'Sq. Yard', 'Bigha', 'Biswa'] as const;
export type AreaUnit = (typeof AREA_UNITS)[number];

export const PROPERTY_TYPES = [
  'Plot',
  'House',
  'Flat',
  'Agricultural',
  'Commercial',
] as const;
export type DemoPropertyType = (typeof PROPERTY_TYPES)[number];

export const PARTY_CATEGORIES = [
  'Male',
  'Female',
  'Joint',
  'Female SC/ST',
  'SC',
  'ST',
  'Senior Citizen',
  'EWS',
  'LIG',
  'Rebate',
] as const;
export type PartyCategory = (typeof PARTY_CATEGORIES)[number];

export const PARTY_ROLES = [
  'Buyer',
  'Seller',
  'Applicant',
  'Owner',
  'Mortgagor',
  'Mortgagee',
  'Witness',
  'Other',
] as const;
export type PartyRole = (typeof PARTY_ROLES)[number];

// --- Customers ---
export const CustomerInputSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(120),
  guardianName: z.string().trim().min(2, "Father's or spouse's name is required").max(120),
  mobile: z
    .string()
    .trim()
    .regex(/^[0-9]{10}$/, 'Enter a valid 10-digit mobile number'),
  address: z.string().trim().min(4, 'Address is required').max(300),
  state: z.string().trim().min(2).max(60).default('Rajasthan'),
  district: z.string().trim().min(2, 'District is required').max(60),
  pinCode: z
    .string()
    .trim()
    .regex(/^([0-9]{6})?$/, 'PIN code must be 6 digits')
    .default(''),
  notes: z.string().trim().max(500).default(''),
});

export type CustomerInput = z.infer<typeof CustomerInputSchema>;

export const CustomerUpdateSchema = CustomerInputSchema.extend({
  version: z.number().int().positive(),
});

export interface CustomerRecord extends CustomerInput {
  id: number;
  sourceTag?: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  transactionCount?: number;
}

export interface DuplicateWarning {
  id: number;
  fullName: string;
  mobile: string;
  reason: string;
}

export const CustomerIdentifierInputSchema = z.object({
  idType: z.enum(['Aadhaar', 'PAN', 'Voter ID', 'Passport', 'Other']),
  rawValue: z.string().trim().min(4, 'Identifier value is required').max(64),
  collectionPurpose: z.string().trim().min(3, 'Collection purpose is required').max(200),
});

export const MergeCustomerSchema = z.object({
  sourceCustomerId: z.number().int().positive(),
  targetCustomerId: z.number().int().positive(),
  confirmMerge: z.literal(true),
});

// --- Properties ---
export const PropertyInputSchema = z.object({
  propertyType: z.enum(PROPERTY_TYPES),
  address: z.string().trim().min(4, 'Property address is required').max(300),
  district: z.string().trim().min(2, 'District is required').max(60),
  tehsil: z.string().trim().max(80).default(''),
  villageLocality: z.string().trim().max(120).default(''),
  wardZone: z.string().trim().max(80).default(''),
  khasraNo: z.string().trim().max(60).default(''),
  plotNo: z.string().trim().max(60).default(''),
  surveyNo: z.string().trim().max(60).default(''),
  areaInput: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, 'Enter a valid numeric area (up to 2 decimals)'),
  areaUnit: z.enum(AREA_UNITS),
  boundaryNorth: z.string().trim().max(120).default(''),
  boundarySouth: z.string().trim().max(120).default(''),
  boundaryEast: z.string().trim().max(120).default(''),
  boundaryWest: z.string().trim().max(120).default(''),
  description: z.string().trim().max(500).default(''),
  dlcReference: z.string().trim().max(120).default(''),
});

export type PropertyInput = z.infer<typeof PropertyInputSchema>;

export const PropertyUpdateSchema = PropertyInputSchema.extend({
  version: z.number().int().positive(),
});

export interface PropertyRecord extends PropertyInput {
  id: number;
  areaSqFtHundredths: number;
  areaSqFtFormatted: string;
  areaSqMFormatted: string;
  conversionFactorUsed: string;
  sourceTag?: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  transactionCount?: number;
}

// --- Calculator & Configurable Rules ---
export const FeeCalculateInputSchema = z.object({
  transactionId: z.number().int().positive().optional(),
  deedCategory: z.enum(DEED_CATEGORIES).default('Sale Deed'),
  propertyType: z.enum(PROPERTY_TYPES).default('Plot'),
  areaSqFtHundredths: z.number().int().positive('Property area must be positive'),
  sampleRatePerSqFtPaise: z.number().int().positive('Rate must be positive'),
  declaredConsiderationPaise: z.number().int().nonnegative(),
  partyCategory: z.enum(PARTY_CATEGORIES).default('Male'),
  isHf: z.boolean().default(false),
  isLease: z.boolean().default(false),
  otherFeesPaise: z.number().int().nonnegative().default(0),
  officialPortalFigurePaise: z.number().int().nonnegative().nullable().optional(),
  manualAdjustmentReason: z.string().trim().max(300).optional(),
  ruleId: z.number().int().positive().optional(),
});

export type FeeCalculateInput = z.infer<typeof FeeCalculateInputSchema>;

export const CreateCalculationRuleSchema = z.object({
  ruleName: z.string().trim().min(3).max(120),
  deedCategory: z.enum([...DEED_CATEGORIES, 'ALL'] as const),
  propertyType: z.enum([...PROPERTY_TYPES, 'ALL'] as const).default('ALL'),
  partyCategory: z.enum([...PARTY_CATEGORIES, 'ALL'] as const).default('ALL'),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date'),
  effectiveTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date')
    .nullable()
    .optional(),
  stampDutyBps: z.number().int().min(0).max(5000),
  tsdBps: z.number().int().min(0).max(5000).default(0),
  registrationFeeBps: z.number().int().min(0).max(5000),
  registrationCapPaise: z.number().int().nonnegative().nullable().optional(),
  surchargeBps: z.number().int().min(0).max(5000).default(0),
  csiBps: z.number().int().min(0).max(5000).default(0),
  siBps: z.number().int().min(0).max(5000).default(0),
  baseRatePerSqFtPaise: z.number().int().nonnegative().default(400000),
  roundingMode: z.enum(['nearest_rupee', 'exact_paise']).default('nearest_rupee'),
  sourceReference: z.string().trim().min(3, 'Official source/notification is required').max(250),
  verifiedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  isSample: z.boolean().default(false),
});

export type CreateCalculationRuleInput = z.infer<typeof CreateCalculationRuleSchema>;

export interface FeeBreakdownItem {
  label: string;
  detail: string;
  amountPaise: number;
  formattedAmount: string;
}

export interface FeeCalculationResult {
  id?: number;
  ruleId?: number | null;
  isSampleRate: boolean;
  sampleNotice: string;
  estimateNotice: string;
  eStampNote: string;
  ruleName: string;
  ruleVersion: number;
  partyCategory: PartyCategory;
  deedCategory: string;
  isHf: boolean;
  isLease: boolean;
  baseValuePaise: number;
  declaredConsiderationPaise: number;
  calculatedValuationPaise: number;
  stampDutyBps: number;
  stampDutyPaise: number;
  tsdPaise: number;
  registrationFeeBps: number;
  registrationCapPaise: number | null;
  registrationFeePaise: number;
  surchargeBps: number;
  surchargePaise: number;
  csiPaise: number;
  siPaise: number;
  otherFeesPaise: number;
  totalPayablePaise: number;
  totalFormatted: string;
  totalInEnglishWords: string;
  officialPortalFigurePaise: number | null;
  portalDiscrepancyPaise: number | null;
  items: FeeBreakdownItem[];
  createdAt: string;
}

// --- Payments ---
export const CreatePaymentSchema = z.object({
  paymentType: z.enum(['Stamp', 'E-Stamp', 'E-Gras', 'E-Registration', 'Office Fee', 'Other']),
  amountPaise: z.number().int().positive('Payment amount must be positive'),
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date'),
  paymentMode: z.enum(['E-Stamp', 'E-Gras', 'Challan', 'Cash', 'UPI', 'Bank Transfer']),
  challanGrnRef: z.string().trim().max(100).default(''),
  notes: z.string().trim().max(300).default(''),
});

// --- Transactions ---
export const TransactionPartyInputSchema = z.object({
  customerId: z.number().int().positive(),
  partyRole: z.enum(PARTY_ROLES),
  ownershipShare: z.string().trim().max(40).default('100%'),
  representativeInfo: z.string().trim().max(150).default(''),
});

export const SaveTransactionDraftSchema = z.object({
  id: z.number().int().positive().optional(),
  deedCategory: z.enum(DEED_CATEGORIES).default('Sale Deed'),
  considerationPaise: z.number().int().nonnegative().default(0),
  notes: z.string().trim().max(2000).default(''),
  parties: z.array(TransactionPartyInputSchema).default([]),
  propertyIds: z.array(z.number().int().positive()).default([]),
  version: z.number().int().positive().optional(),
});

export type SaveTransactionDraftInput = z.infer<typeof SaveTransactionDraftSchema>;

export const InternalTransitionSchema = z.object({
  toStatus: z.enum(INTERNAL_STATUSES),
  reason: z.string().trim().max(400).optional(),
});

export const GovtTrackingUpdateSchema = z.object({
  portalName: z.string().trim().min(2).max(100).default('Rajasthan e-Panjiyan'),
  govtStatus: z.enum(GOVT_STATUSES),
  crnNumber: z.string().trim().max(80).default(''),
  applicationRef: z.string().trim().max(80).default(''),
  submittedAt: z.string().trim().max(40).nullable().optional(),
  operatorNotes: z.string().trim().max(500).default(''),
  confirmExternalSubmission: z.boolean().optional(),
});

export type GovtTrackingUpdateInput = z.infer<typeof GovtTrackingUpdateSchema>;

export const GenerateDocumentSchema = z.object({
  paperSize: z.enum(['A4', 'Legal']).default('A4'),
  topMarginMm: z.number().int().min(10).max(80).default(25),
  templateId: z.number().int().positive().optional(),
});
