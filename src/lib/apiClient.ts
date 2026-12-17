import type { DeedCategory, PaperSize } from '@shared/constants/app';
import type { GovtStatus, InternalStatus } from '@shared/constants/status';
import type {
  AuthStatusResponse,
  CreateUserInput,
  FirstRunSetupInput,
  FirstRunSetupResponse,
  LoginInput,
  PublicUser,
} from '@shared/schemas/auth';
import type {
  CreateCalculationRuleInput,
  CustomerInput,
  CustomerRecord,
  DuplicateWarning,
  FeeCalculateInput,
  FeeCalculationResult,
  GovtTrackingUpdateInput,
  PropertyInput,
  PropertyRecord,
  SaveTransactionDraftInput,
} from '@shared/schemas/domain';
import type {
  AppInfoResponse,
  PingRequest,
  PingResponse,
} from '@shared/schemas/ipc';

export interface AuditLogEntry {
  id: number;
  event_time: string;
  user_id: number | null;
  username: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details_json: string;
  prev_hash: string;
  entry_hash: string;
}

export interface AuditVerifyResponse {
  valid: boolean;
  checkedCount: number;
  brokenAtId: number | null;
}

export interface TransactionListItem {
  id: number;
  referenceNo: string;
  financialYear: string;
  deedCategory: DeedCategory;
  internalStatus: InternalStatus;
  govtStatus: GovtStatus;
  crnNumber: string;
  primaryPartyName: string;
  primaryPropertyType: string;
  considerationPaise: number;
  considerationFormatted: string;
  approvalValid: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface GeneratedDocItem {
  id: number;
  transactionId?: number;
  referenceNo?: string;
  deedCategory?: string;
  docVersion: number;
  templateVersion: number;
  paperSize: PaperSize;
  docxSha256: string;
  pdfSha256: string | null;
  approvalStatus: 'Draft' | 'Approved' | 'Superseded';
  approvedAt: string | null;
  mismatchWarning?: string | null;
  isDemo: number | boolean;
  createdAt: string;
  generatedByName?: string;
}

export interface PaymentItem {
  id: number;
  transactionId: number;
  paymentType: string;
  amountPaise: number;
  amountFormatted: string;
  paymentDate: string;
  paymentMode: string;
  challanGrnRef: string;
  notes: string;
  createdAt: string;
  recordedByName: string;
}

export interface AttachmentItem {
  id: number;
  category: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  sha256Hash: string;
  createdAt: string;
  uploadedByName: string;
}

export interface TransactionDetailResponse {
  transaction: {
    id: number;
    referenceNo: string;
    financialYear: string;
    deedCategory: DeedCategory;
    internalStatus: InternalStatus;
    govtStatus: GovtStatus;
    considerationPaise: number;
    considerationFormatted: string;
    approvalValid: boolean;
    approvedAt: string | null;
    notes: string;
    isDemo: boolean;
    version: number;
    createdAt: string;
    updatedAt: string;
  };
  parties: Array<{
    id: number;
    customerId: number;
    partyRole: string;
    ownershipShare: string;
    representativeInfo: string;
    fullName: string;
    guardianName: string;
    mobile: string;
    address: string;
    district: string;
  }>;
  properties: Array<{
    id: number;
    propertyId: number;
    propertyType: string;
    address: string;
    district: string;
    tehsil: string;
    villageLocality: string;
    khasraNo: string;
    plotNo: string;
    areaInput: string;
    areaUnit: string;
    areaSqFtHundredths: number;
    conversionFactorUsed: string;
    boundaryNorth: string;
    boundarySouth: string;
    boundaryEast: string;
    boundaryWest: string;
  }>;
  calculation: FeeCalculationResult | null;
  documents: GeneratedDocItem[];
  payments: PaymentItem[];
  attachments: AttachmentItem[];
  snapshots: Array<{
    id: number;
    snapshotVersion: number;
    payloadSha256: string;
    isValid: number;
    invalidatedReason: string | null;
    createdAt: string;
  }>;
  govtTracking: {
    portalName: string;
    crnNumber: string;
    applicationRef: string;
    submittedAt: string | null;
    govtStatus: GovtStatus;
    lastCheckedAt: string | null;
    operatorNotes: string;
    updatedAt: string;
  };
  statusHistory: Array<{
    id: number;
    statusDomain: 'internal' | 'government';
    fromStatus: string;
    toStatus: string;
    reason: string | null;
    changedAt: string;
    changedByName: string;
  }>;
}

export interface DashboardResponse {
  stats: {
    totalTransactions: number;
    drafts: number;
    pendingReview: number;
    underProcess: number;
    registered: number;
    importedRecords: number;
    generatedDocuments: number;
  };
  attentionItems: Array<{
    id: number;
    referenceNo: string;
    internalStatus: string;
    govtStatus: string;
    approvalValid: boolean;
    updatedAt: string;
    primaryParty: string | null;
    attentionReason: string;
  }>;
  recentTransactions: Array<{
    id: number;
    referenceNo: string;
    deedCategory: string;
    internalStatus: string;
    govtStatus: string;
    considerationPaise: number;
    considerationFormatted: string;
    updatedAt: string;
    crnNumber: string;
    primaryParty: string | null;
  }>;
  latestBackup: {
    id: number;
    backupType: string;
    verifiedOk: boolean;
    createdAt: string;
  } | null;
}

export interface CalculationRuleItem {
  id: number;
  ruleName: string;
  ruleVersion: number;
  deedCategory: string;
  propertyType: string;
  partyCategory: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  stampDutyBps: number;
  tsdBps: number;
  registrationFeeBps: number;
  registrationCapPaise: number | null;
  surchargeBps: number;
  csiBps: number;
  siBps: number;
  baseRatePerSqFtPaise: number;
  roundingMode: 'nearest_rupee' | 'exact_paise';
  sourceReference: string;
  verifiedAt: string | null;
  isSample: boolean;
  createdAt: string;
}

export interface ReportResponse {
  rows: Array<{
    sNo: number;
    id: number;
    referenceNo: string;
    sellerBuyerLabel: string;
    deedCategory: string;
    date: string;
    internalStatus: string;
    govtStatus: string;
    crnNumber: string;
    sourceTag: string;
    faceValuePaise: number;
    faceValueFormatted: string;
    calcStampPaise: number;
    calcRegPaise: number;
    calcTotalPaise: number;
    calcTotalFormatted: string;
    paidStampPaise: number;
    paidEStampPaise: number;
    paidEGrasPaise: number;
    paidERegPaise: number;
    paidTotalPaise: number;
    paidTotalFormatted: string;
  }>;
  totals: {
    count: number;
    faceValueFormatted: string;
    calcStampFormatted: string;
    calcRegFormatted: string;
    calcTotalFormatted: string;
    paidStampFormatted: string;
    paidEStampFormatted: string;
    paidEGrasFormatted: string;
    paidERegFormatted: string;
    paidTotalFormatted: string;
  };
  statusSummary: {
    pendingInternal: number;
    registeredGovt: number;
    closedInternal: number;
    importedRecords: number;
  };
  byDeedType: Array<{
    deedCategory: string;
    count: number;
    calcTotalFormatted: string;
    paidTotalFormatted: string;
  }>;
}

export interface BackupListItem {
  id: number;
  backupType: string;
  filename: string;
  manifestSha256: string;
  verifiedOk: boolean;
  recordSummary: {
    users: number;
    customers: number;
    properties: number;
    transactions: number;
    documents: number;
  };
  createdAt: string;
  createdByName: string;
}

export interface BackupPreviewResponse {
  filename: string;
  createdAt: string;
  backupType: string;
  recordCounts: {
    users: number;
    customers: number;
    properties: number;
    transactions: number;
    documents: number;
  };
  fileCount: number;
  verifiedOk: boolean;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // Ignore
    }
    throw new Error(message);
  }

  return (await res.json()) as T;
}

export const apiClient = {
  app: {
    getInfo: () => fetchJson<AppInfoResponse>('/api/app/info'),
    ping: (payload: PingRequest = {}) =>
      fetchJson<PingResponse>('/api/app/ping', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
  },
  auth: {
    getStatus: () => fetchJson<AuthStatusResponse>('/api/auth/status'),
    demoLogin: () =>
      fetchJson<{
        user: PublicUser;
        recoveryKey: string | null;
        demoPasswordHint: string;
      }>('/api/auth/demo-login', { method: 'POST', body: '{}' }),
    setup: (input: FirstRunSetupInput) =>
      fetchJson<FirstRunSetupResponse>('/api/auth/setup', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    login: (input: LoginInput) =>
      fetchJson<{ user: PublicUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    logout: () =>
      fetchJson<{ ok: boolean }>('/api/auth/logout', {
        method: 'POST',
        body: '{}',
      }),
    lock: () =>
      fetchJson<{ locked: boolean }>('/api/auth/lock', {
        method: 'POST',
        body: '{}',
      }),
    unlock: (password: string) =>
      fetchJson<{ user: PublicUser; locked: boolean }>('/api/auth/unlock', {
        method: 'POST',
        body: JSON.stringify({ password }),
      }),
  },
  dashboard: {
    getSummary: () => fetchJson<DashboardResponse>('/api/dashboard'),
  },
  search: {
    query: (q: string) =>
      fetchJson<{
        transactions: Array<{
          id: number;
          referenceNo: string;
          deedCategory: string;
          internalStatus: string;
          govtStatus: string;
          crnNumber: string;
        }>;
        customers: Array<{
          id: number;
          fullName: string;
          mobile: string;
          district: string;
        }>;
        properties: Array<{
          id: number;
          propertyType: string;
          plotNo: string;
          khasraNo: string;
          address: string;
        }>;
      }>(`/api/search?q=${encodeURIComponent(q)}`),
  },
  customers: {
    list: (q = '') =>
      fetchJson<{ customers: CustomerRecord[] }>(
        `/api/customers?q=${encodeURIComponent(q)}`
      ),
    detail: (id: number) =>
      fetchJson<{
        customer: CustomerRecord;
        transactions: Array<{
          id: number;
          reference_no: string;
          deed_category: string;
          internal_status: string;
          govt_status: string;
          party_role: string;
          created_at: string;
        }>;
        identifiers: Array<{
          id: number;
          idType: string;
          maskedValue: string;
          collectionPurpose: string;
          createdAt: string;
        }>;
      }>(`/api/customers/${id}`),
    create: (input: CustomerInput) =>
      fetchJson<{
        customer: CustomerRecord;
        duplicateWarnings: DuplicateWarning[];
      }>('/api/customers', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    update: (id: number, input: CustomerInput & { version: number }) =>
      fetchJson<{
        customer: CustomerRecord;
        invalidatedTransactionIds: number[];
      }>(`/api/customers/${id}`, {
        method: 'PUT',
        body: JSON.stringify(input),
      }),
    addIdentifier: (
      customerId: number,
      input: { idType: string; rawValue: string; collectionPurpose: string }
    ) =>
      fetchJson(`/api/customers/${customerId}/identifiers`, {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    revealIdentifier: (identifierId: number, reason: string) =>
      fetchJson<{ id: number; idType: string; rawValue: string }>(
        `/api/identifiers/${identifierId}/reveal`,
        {
          method: 'POST',
          body: JSON.stringify({ reason }),
        }
      ),
    merge: (sourceCustomerId: number, targetCustomerId: number) =>
      fetchJson('/api/customers/merge', {
        method: 'POST',
        body: JSON.stringify({
          sourceCustomerId,
          targetCustomerId,
          confirmMerge: true,
        }),
      }),
  },
  properties: {
    list: (q = '') =>
      fetchJson<{ properties: PropertyRecord[] }>(
        `/api/properties?q=${encodeURIComponent(q)}`
      ),
    detail: (id: number) =>
      fetchJson<{
        property: PropertyRecord;
        transactions: Array<{
          id: number;
          reference_no: string;
          deed_category: string;
          internal_status: string;
          govt_status: string;
          created_at: string;
        }>;
      }>(`/api/properties/${id}`),
    create: (input: PropertyInput) =>
      fetchJson<{ property: PropertyRecord }>('/api/properties', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    update: (id: number, input: PropertyInput & { version: number }) =>
      fetchJson<{
        property: PropertyRecord;
        invalidatedTransactionIds: number[];
      }>(`/api/properties/${id}`, {
        method: 'PUT',
        body: JSON.stringify(input),
      }),
  },
  calculator: {
    calculate: (input: Partial<FeeCalculateInput> & { areaSqFtHundredths: number; sampleRatePerSqFtPaise: number; declaredConsiderationPaise: number }) =>
      fetchJson<{ calculation: FeeCalculationResult }>(
        '/api/calculator/calculate',
        {
          method: 'POST',
          body: JSON.stringify(input),
        }
      ),
  },
  rules: {
    list: () => fetchJson<{ rules: CalculationRuleItem[] }>('/api/rules'),
    create: (input: CreateCalculationRuleInput) =>
      fetchJson<{ rule: CalculationRuleItem }>('/api/rules', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
  },
  transactions: {
    list: (params?: {
      q?: string;
      deedCategory?: string;
      internalStatus?: string;
      govtStatus?: string;
      sortBy?: string;
      sortDir?: 'asc' | 'desc';
    }) => {
      const qs = new URLSearchParams();
      if (params?.q) qs.set('q', params.q);
      if (params?.deedCategory) qs.set('deedCategory', params.deedCategory);
      if (params?.internalStatus) qs.set('internalStatus', params.internalStatus);
      if (params?.govtStatus) qs.set('govtStatus', params.govtStatus);
      if (params?.sortBy) qs.set('sortBy', params.sortBy);
      if (params?.sortDir) qs.set('sortDir', params.sortDir);
      return fetchJson<{ transactions: TransactionListItem[] }>(
        `/api/transactions?${qs.toString()}`
      );
    },
    detail: (id: number) =>
      fetchJson<TransactionDetailResponse>(`/api/transactions/${id}`),
    saveDraft: (input: SaveTransactionDraftInput) =>
      fetchJson<TransactionDetailResponse>('/api/transactions/draft', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    duplicate: (id: number) =>
      fetchJson<TransactionDetailResponse>(`/api/transactions/${id}/duplicate`, {
        method: 'POST',
        body: '{}',
      }),
    archive: (id: number, reason: string) =>
      fetchJson<{ archived: boolean; id: number }>(
        `/api/transactions/${id}/archive`,
        { method: 'POST', body: JSON.stringify({ reason }) }
      ),
    transition: (id: number, toStatus: InternalStatus, reason?: string) =>
      fetchJson<TransactionDetailResponse>(
        `/api/transactions/${id}/transition`,
        {
          method: 'POST',
          body: JSON.stringify({ toStatus, reason }),
        }
      ),
    approve: (id: number) =>
      fetchJson<TransactionDetailResponse>(`/api/transactions/${id}/approve`, {
        method: 'POST',
        body: '{}',
      }),
    updateGovernment: (id: number, input: GovtTrackingUpdateInput) =>
      fetchJson<TransactionDetailResponse>(
        `/api/transactions/${id}/government`,
        {
          method: 'POST',
          body: JSON.stringify(input),
        }
      ),
    addPayment: (
      id: number,
      input: {
        paymentType: string;
        amountPaise: number;
        paymentDate: string;
        paymentMode: string;
        challanGrnRef: string;
        notes: string;
      }
    ) =>
      fetchJson<{ payments: PaymentItem[] }>(`/api/transactions/${id}/payments`, {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    uploadAttachment: (
      id: number,
      input: { category: string; originalName: string; mimeType: string; rawBase64: string }
    ) =>
      fetchJson<{ attachments: AttachmentItem[] }>(
        `/api/transactions/${id}/attachments`,
        { method: 'POST', body: JSON.stringify(input) }
      ),
    generateDocument: (
      id: number,
      input: { paperSize: PaperSize; topMarginMm: number; templateId?: number }
    ) =>
      fetchJson<{ document: GeneratedDocItem }>(
        `/api/transactions/${id}/documents/generate`,
        {
          method: 'POST',
          body: JSON.stringify(input),
        }
      ),
    reimportDocx: (
      id: number,
      input: { originalFilename: string; rawBase64: string }
    ) =>
      fetchJson<{ document: GeneratedDocItem }>(
        `/api/transactions/${id}/documents/reimport`,
        { method: 'POST', body: JSON.stringify(input) }
      ),
  },
  documents: {
    list: () => fetchJson<{ documents: GeneratedDocItem[] }>('/api/documents'),
    approve: (docId: number) =>
      fetchJson<{ document: GeneratedDocItem }>(
        `/api/documents/${docId}/approve`,
        { method: 'POST', body: '{}' }
      ),
    listTemplates: () =>
      fetchJson<{
        templates: Array<{
          id: number;
          name: string;
          deedCategory: string;
          templateVersion: number;
          paperSize: string;
          sha256Hash: string;
          createdAt: string;
        }>;
      }>('/api/templates'),
    uploadTemplate: (input: {
      name: string;
      deedCategory: DeedCategory;
      paperSize: PaperSize;
      originalFilename: string;
      rawBase64: string;
    }) =>
      fetchJson<{
        template: { id: number; name: string; deedCategory: string; unknownTags: string[] };
      }>('/api/templates/upload', { method: 'POST', body: JSON.stringify(input) }),
  },
  reports: {
    get: (params?: {
      fromDate?: string;
      toDate?: string;
      deedCategory?: string;
      internalStatus?: string;
      govtStatus?: string;
      partyQuery?: string;
    }) => {
      const qs = new URLSearchParams();
      if (params?.fromDate) qs.set('fromDate', params.fromDate);
      if (params?.toDate) qs.set('toDate', params.toDate);
      if (params?.deedCategory) qs.set('deedCategory', params.deedCategory);
      if (params?.internalStatus) qs.set('internalStatus', params.internalStatus);
      if (params?.govtStatus) qs.set('govtStatus', params.govtStatus);
      if (params?.partyQuery) qs.set('partyQuery', params.partyQuery);
      return fetchJson<ReportResponse>(`/api/reports?${qs.toString()}`);
    },
  },
  import: {
    preview: (csvText: string, mapping: Record<string, string>) =>
      fetchJson<{
        totalRows: number;
        validCount: number;
        errorCount: number;
        duplicateCount: number;
        errors: Array<{ rowNumber: number; message: string }>;
        duplicateWarnings: Array<{ rowNumber: number; message: string }>;
      }>('/api/import/preview', {
        method: 'POST',
        body: JSON.stringify({ csvText, mapping }),
      }),
    execute: (csvText: string, mapping: Record<string, string>) =>
      fetchJson<{
        importedCount: number;
        skippedCount: number;
        preBackupFilename: string;
      }>('/api/import/execute', {
        method: 'POST',
        body: JSON.stringify({ csvText, mapping }),
      }),
  },
  settings: {
    get: () =>
      fetchJson<{
        officeName: string;
        uiTheme: 'light' | 'dark';
        bighaToSqFt: string;
        biswaToSqFt: string;
      }>('/api/settings'),
    update: (input: {
      officeName?: string;
      bighaToSqFt?: string;
      biswaToSqFt?: string;
      uiTheme?: 'light' | 'dark';
    }) =>
      fetchJson<{ updated: boolean }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(input),
      }),
  },
  backups: {
    list: () => fetchJson<{ backups: BackupListItem[] }>('/api/backups'),
    create: () =>
      fetchJson<{ backup: BackupListItem }>('/api/backups/create', {
        method: 'POST',
        body: '{}',
      }),
    runScheduled: () =>
      fetchJson<{ created: boolean; reason?: string }>('/api/backups/scheduled', {
        method: 'POST',
        body: '{}',
      }),
    preview: (input: {
      filename?: string;
      rawBase64?: string;
      recoveryKey?: string;
    }) =>
      fetchJson<{ preview: BackupPreviewResponse }>('/api/backups/preview', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    restore: (input: {
      filename?: string;
      rawBase64?: string;
      recoveryKey?: string;
    }) =>
      fetchJson<{
        restored: boolean;
        source: string;
        safetyBackupFilename: string;
      }>('/api/backups/restore', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
  },
  users: {
    list: () => fetchJson<{ users: PublicUser[] }>('/api/users'),
    create: (input: CreateUserInput) =>
      fetchJson<{ user: PublicUser }>('/api/users', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
  },
  audit: {
    list: () => fetchJson<{ logs: AuditLogEntry[] }>('/api/audit-logs'),
    verify: () => fetchJson<AuditVerifyResponse>('/api/audit-logs/verify'),
  },
};
