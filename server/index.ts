import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { DEED_CATEGORIES, type AppMode, type PaperSize } from '../shared/constants/app';
import {
  CreateUserSchema,
  FirstRunSetupSchema,
  LoginSchema,
  UnlockSchema,
} from '../shared/schemas/auth';
import {
  CreateCalculationRuleSchema,
  CreatePaymentSchema,
  CustomerIdentifierInputSchema,
  CustomerInputSchema,
  CustomerUpdateSchema,
  FeeCalculateInputSchema,
  GenerateDocumentSchema,
  GovtTrackingUpdateSchema,
  InternalTransitionSchema,
  MergeCustomerSchema,
  PropertyInputSchema,
  PropertyUpdateSchema,
  SaveTransactionDraftSchema,
} from '../shared/schemas/domain';
import {
  AppInfoResponse,
  PingRequestSchema,
  PingResponse,
} from '../shared/schemas/ipc';
import { openDatabase, resolveDataPaths } from './db/database';
import { runMigrations } from './db/migrator';
import { listRecentAuditLogs, verifyAuditChain } from './security/auditLogger';
import { AuthError, AuthService, SessionRecord } from './security/authService';
import {
  getVerifiedAttachmentBytes,
  uploadTransactionAttachment,
} from './services/attachmentService';
import {
  createVerifiedBackup,
  getBackupDownloadBytes,
  listBackups,
  previewBackupByFilename,
  restoreFromBackupFile,
  runScheduledBackupIfDue,
} from './services/backupService';
import { saveTransactionCalculation } from './services/calculatorEngine';
import {
  addCustomerIdentifier,
  createCustomer,
  DomainError,
  getCustomerDetail,
  listCustomers,
  mergeCustomers,
  revealCustomerIdentifier,
  updateCustomer,
} from './services/customerService';
import { getDashboardSummary, globalSearch } from './services/dashboardService';
import {
  approveGeneratedDocument,
  generateDeedDocument,
  getVerifiedDocumentBytes,
  listAllGeneratedDocuments,
  listTemplates,
  reimportEditedDocx,
  uploadDocxTemplate,
} from './services/documentService';
import { executeLegacyImport, previewLegacyImport } from './services/importService';
import { addTransactionPayment } from './services/paymentsService';
import {
  createProperty,
  getAreaSettings,
  getPropertyDetail,
  listProperties,
  updateProperty,
} from './services/propertyService';
import { exportReportCsv, generateReportData } from './services/reportService';
import {
  createCalculationRule,
  listCalculationRules,
} from './services/rulesEngineService';
import {
  approveTransaction,
  archiveTransaction,
  duplicateTransactionAsDraft,
  getTransactionDetail,
  listTransactions,
  saveTransactionDraft,
  transitionInternalStatus,
  updateGovernmentTracking,
} from './services/transactionService';

const APP_MODE: AppMode =
  process.env.PROPERTYDESK_MODE === 'production' ? 'production' : 'demo';

const HOST = '127.0.0.1';
const DEFAULT_PORT = Number(process.env.PROPERTYDESK_PORT || 43110);
const DIST_DIR = path.resolve(__dirname, '..', '..', 'dist');
const PKG_VERSION = '0.4.0-demo';
const SESSION_COOKIE_NAME = 'pd_session';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
};

const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'self'",
  "frame-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

export interface ServerBundle {
  server: http.Server;
  db: DatabaseSync;
  authService: AuthService;
  close: () => Promise<void>;
}

function setSecurityHeaders(res: http.ServerResponse): void {
  res.setHeader('Content-Security-Policy', CSP_HEADER);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'no-referrer');
}

function sendJson(
  res: http.ServerResponse,
  statusCode: number,
  body: unknown,
  extraHeaders?: Record<string, string | string[]>
): void {
  setSecurityHeaders(res);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...(extraHeaders ?? {}),
  });
  res.end(JSON.stringify(body));
}

function parseSessionCookie(req: http.IncomingMessage): string | null {
  const rawCookie = req.headers.cookie;
  if (!rawCookie) return null;
  for (const part of rawCookie.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    if (name === SESSION_COOKIE_NAME) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function makeSessionCookie(token: string, maxAgeSeconds?: number): string {
  const base = `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/`;
  return maxAgeSeconds !== undefined ? `${base}; Max-Age=${maxAgeSeconds}` : base;
}

function isAllowedSameOriginWrite(req: http.IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (origin) {
    try {
      const parsed = new URL(origin);
      if (parsed.hostname !== HOST && parsed.hostname !== 'localhost') {
        return false;
      }
    } catch {
      return false;
    }
  }
  const fetchSite = req.headers['sec-fetch-site'];
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
    return false;
  }
  return true;
}

async function readJsonBody(req: http.IncomingMessage, maxBytes = 1024 * 1024): Promise<unknown> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      throw new DomainError('Request payload too large', 413);
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

function serveStaticFile(reqPath: string, res: http.ServerResponse): void {
  const cleanPath = reqPath === '/' ? '/index.html' : reqPath;
  const resolved = path.resolve(DIST_DIR, `.${cleanPath}`);
  if (!resolved.startsWith(DIST_DIR)) {
    sendJson(res, 403, { error: 'Forbidden' });
    return;
  }

  let targetFile = resolved;
  if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
    targetFile = path.join(DIST_DIR, 'index.html');
  }

  const ext = path.extname(targetFile).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  setSecurityHeaders(res);
  res.writeHead(200, { 'Content-Type': contentType });
  fs.createReadStream(targetFile).pipe(res);
}

function requireUnlockedSession(
  authService: AuthService,
  req: http.IncomingMessage
): SessionRecord {
  const token = parseSessionCookie(req);
  const session = authService.getSession(token);
  if (!session) {
    throw new AuthError('Authentication required', 401);
  }
  if (session.locked) {
    throw new AuthError('Session is locked. Unlock to continue.', 423);
  }
  authService.touchSession(session.token);
  return session;
}

function parsePositiveId(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new DomainError('Invalid record ID', 400);
  }
  return id;
}

const BackupActionSchema = z.object({
  filename: z.string().min(1).optional(),
  rawBase64: z.string().min(1).optional(),
  recoveryKey: z.string().optional(),
});

const ReasonSchema = z.object({
  reason: z.string().trim().min(3, 'Reason is required').max(300),
});

const AttachmentUploadSchema = z.object({
  category: z.string().trim().min(2).max(60),
  originalName: z.string().trim().min(3).max(160),
  mimeType: z.string().trim().max(100).default('application/pdf'),
  rawBase64: z.string().min(1),
});

const TemplateUploadSchema = z.object({
  name: z.string().trim().min(2).max(120),
  deedCategory: z.enum(DEED_CATEGORIES),
  paperSize: z.enum(['A4', 'Legal']).default('A4'),
  originalFilename: z.string().trim().min(5),
  rawBase64: z.string().min(1),
});

const ReimportDocxSchema = z.object({
  originalFilename: z.string().trim().min(5),
  rawBase64: z.string().min(1),
});

const UpdateSettingsSchema = z.object({
  officeName: z.string().trim().min(2).max(150).optional(),
  bighaToSqFt: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
  biswaToSqFt: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
  uiTheme: z.enum(['light', 'dark']).optional(),
});

const ImportMappingSchema = z.object({
  customerName: z.string().min(1),
  guardianName: z.string().optional(),
  mobile: z.string().min(1),
  address: z.string().optional(),
  district: z.string().optional(),
  propertyType: z.string().optional(),
  propertyAddress: z.string().optional(),
  areaInput: z.string().optional(),
  areaUnit: z.string().optional(),
  deedCategory: z.string().optional(),
  considerationRupees: z.string().optional(),
});

const ImportRequestSchema = z.object({
  csvText: z.string().min(1),
  mapping: ImportMappingSchema,
});

export function createPropertyDeskApp(options?: {
  dataDir?: string;
  allowTestKeyFallback?: boolean;
  idleTimeoutMs?: number;
  mode?: AppMode;
}): ServerBundle {
  const effectiveMode: AppMode = options?.mode ?? APP_MODE;
  const paths = resolveDataPaths(options?.dataDir);
  let db = openDatabase(paths.dbFile);
  runMigrations(db, paths);
  const authService = new AuthService(db, {
    idleTimeoutMs: options?.idleTimeoutMs,
    allowTestKeyFallback: options?.allowTestKeyFallback,
  });

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${HOST}:${DEFAULT_PORT}`);
      const token = parseSessionCookie(req);
      const method = req.method || 'GET';

      if (
        (method === 'POST' || method === 'PUT' || method === 'DELETE') &&
        url.pathname.startsWith('/api/') &&
        !isAllowedSameOriginWrite(req)
      ) {
        sendJson(res, 403, { error: 'Blocked cross-origin request' });
        return;
      }

      // --- App & Auth ---
      if (url.pathname === '/api/app/info' && method === 'GET') {
        const info: AppInfoResponse = {
          appName: 'PropertyDesk',
          version: PKG_VERSION,
          mode: effectiveMode,
          electronVersion: `Node ${process.versions.node} (Local Host)`,
          platform: process.platform,
          isPackaged: false,
          localDataRootName: path.basename(paths.rootDir) || 'PropertyDesk',
        };
        sendJson(res, 200, info);
        return;
      }

      if (url.pathname === '/api/app/ping' && method === 'POST') {
        const parsed = PingRequestSchema.safeParse(await readJsonBody(req));
        if (!parsed.success) {
          sendJson(res, 400, { error: 'Invalid request parameters' });
          return;
        }
        const response: PingResponse = {
          ok: true,
          serverTimeIso: new Date().toISOString(),
          mode: effectiveMode,
        };
        sendJson(res, 200, response);
        return;
      }

      if (url.pathname === '/api/auth/status' && method === 'GET') {
        sendJson(res, 200, authService.getAuthStatus(token));
        return;
      }

      if (url.pathname === '/api/auth/demo-login' && method === 'POST') {
        if (effectiveMode !== 'demo') {
          sendJson(res, 403, { error: 'Demo login is disabled in production mode' });
          return;
        }
        const demoRes = authService.demoQuickLogin();
        sendJson(
          res,
          200,
          {
            user: demoRes.user,
            recoveryKey: demoRes.recoveryKey,
            demoPasswordHint: demoRes.demoPasswordHint,
          },
          { 'Set-Cookie': makeSessionCookie(demoRes.sessionToken) }
        );
        return;
      }

      if (url.pathname === '/api/auth/setup' && method === 'POST') {
        const parsed = FirstRunSetupSchema.parse(await readJsonBody(req));
        const { result, sessionToken } = authService.firstRunSetup(parsed);
        sendJson(res, 201, result, {
          'Set-Cookie': makeSessionCookie(sessionToken),
        });
        return;
      }

      if (url.pathname === '/api/auth/login' && method === 'POST') {
        const parsed = LoginSchema.parse(await readJsonBody(req));
        const { user, sessionToken } = authService.login(parsed);
        sendJson(
          res,
          200,
          { user },
          { 'Set-Cookie': makeSessionCookie(sessionToken) }
        );
        return;
      }

      if (url.pathname === '/api/auth/logout' && method === 'POST') {
        authService.logout(token);
        sendJson(
          res,
          200,
          { ok: true },
          { 'Set-Cookie': makeSessionCookie('', 0) }
        );
        return;
      }

      if (url.pathname === '/api/auth/lock' && method === 'POST') {
        const session = authService.getSession(token);
        if (!session) throw new AuthError('Authentication required', 401);
        authService.lockSession(session.token);
        sendJson(res, 200, { locked: true });
        return;
      }

      if (url.pathname === '/api/auth/unlock' && method === 'POST') {
        const session = authService.getSession(token);
        if (!session) throw new AuthError('Session expired. Please sign in again.', 401);
        const parsed = UnlockSchema.parse(await readJsonBody(req));
        const user = authService.unlockSession(session.token, parsed.password);
        sendJson(res, 200, { user, locked: false });
        return;
      }

      // --- Dashboard & Global Search ---
      if (url.pathname === '/api/dashboard' && method === 'GET') {
        requireUnlockedSession(authService, req);
        sendJson(res, 200, getDashboardSummary(db));
        return;
      }

      if (url.pathname === '/api/search' && method === 'GET') {
        requireUnlockedSession(authService, req);
        const q = url.searchParams.get('q') ?? '';
        sendJson(res, 200, globalSearch(db, q));
        return;
      }

      // --- Customers, Identifiers & Merge ---
      if (url.pathname === '/api/customers' && method === 'GET') {
        requireUnlockedSession(authService, req);
        const q = url.searchParams.get('q') ?? '';
        sendJson(res, 200, { customers: listCustomers(db, q) });
        return;
      }

      if (url.pathname === '/api/customers' && method === 'POST') {
        const actor = requireUnlockedSession(authService, req);
        const input = CustomerInputSchema.parse(await readJsonBody(req));
        sendJson(res, 201, createCustomer(db, actor, input));
        return;
      }

      if (url.pathname === '/api/customers/merge' && method === 'POST') {
        const actor = requireUnlockedSession(authService, req);
        const input = MergeCustomerSchema.parse(await readJsonBody(req));
        sendJson(
          res,
          200,
          mergeCustomers(db, actor, input.sourceCustomerId, input.targetCustomerId)
        );
        return;
      }

      const customerMatch = url.pathname.match(/^\/api\/customers\/(\d+)$/);
      if (customerMatch) {
        const id = parsePositiveId(customerMatch[1]);
        if (method === 'GET') {
          requireUnlockedSession(authService, req);
          sendJson(res, 200, getCustomerDetail(db, id));
          return;
        }
        if (method === 'PUT') {
          const actor = requireUnlockedSession(authService, req);
          const input = CustomerUpdateSchema.parse(await readJsonBody(req));
          sendJson(res, 200, updateCustomer(db, actor, id, input));
          return;
        }
      }

      const custIdAddMatch = url.pathname.match(/^\/api\/customers\/(\d+)\/identifiers$/);
      if (custIdAddMatch && method === 'POST') {
        const actor = requireUnlockedSession(authService, req);
        const id = parsePositiveId(custIdAddMatch[1]);
        const input = CustomerIdentifierInputSchema.parse(await readJsonBody(req));
        const masterKey = authService.getMasterKey();
        sendJson(res, 201, {
          identifier: addCustomerIdentifier(db, masterKey, actor, id, input),
        });
        return;
      }

      const idRevealMatch = url.pathname.match(/^\/api\/identifiers\/(\d+)\/reveal$/);
      if (idRevealMatch && method === 'POST') {
        const actor = requireUnlockedSession(authService, req);
        const identifierId = parsePositiveId(idRevealMatch[1]);
        const { reason } = ReasonSchema.parse(await readJsonBody(req));
        const masterKey = authService.getMasterKey();
        sendJson(
          res,
          200,
          revealCustomerIdentifier(db, masterKey, actor, identifierId, reason)
        );
        return;
      }

      // --- Properties ---
      if (url.pathname === '/api/properties' && method === 'GET') {
        requireUnlockedSession(authService, req);
        const q = url.searchParams.get('q') ?? '';
        sendJson(res, 200, { properties: listProperties(db, q) });
        return;
      }

      if (url.pathname === '/api/properties' && method === 'POST') {
        const actor = requireUnlockedSession(authService, req);
        const input = PropertyInputSchema.parse(await readJsonBody(req));
        sendJson(res, 201, { property: createProperty(db, actor, input) });
        return;
      }

      const propertyMatch = url.pathname.match(/^\/api\/properties\/(\d+)$/);
      if (propertyMatch) {
        const id = parsePositiveId(propertyMatch[1]);
        if (method === 'GET') {
          requireUnlockedSession(authService, req);
          sendJson(res, 200, getPropertyDetail(db, id));
          return;
        }
        if (method === 'PUT') {
          const actor = requireUnlockedSession(authService, req);
          const input = PropertyUpdateSchema.parse(await readJsonBody(req));
          sendJson(res, 200, updateProperty(db, actor, id, input));
          return;
        }
      }

      // --- Calculator & Rules Engine ---
      if (url.pathname === '/api/calculator/calculate' && method === 'POST') {
        const actor = requireUnlockedSession(authService, req);
        const input = FeeCalculateInputSchema.parse(await readJsonBody(req));
        sendJson(res, 200, {
          calculation: saveTransactionCalculation(db, actor, input),
        });
        return;
      }

      if (url.pathname === '/api/rules' && method === 'GET') {
        requireUnlockedSession(authService, req);
        sendJson(res, 200, { rules: listCalculationRules(db) });
        return;
      }

      if (url.pathname === '/api/rules' && method === 'POST') {
        const actor = requireUnlockedSession(authService, req);
        const input = CreateCalculationRuleSchema.parse(await readJsonBody(req));
        sendJson(res, 201, { rule: createCalculationRule(db, actor, input) });
        return;
      }

      // --- Transactions, Payments & Attachments ---
      if (url.pathname === '/api/transactions' && method === 'GET') {
        requireUnlockedSession(authService, req);
        const transactions = listTransactions(db, {
          search: url.searchParams.get('q') ?? '',
          deedCategory: url.searchParams.get('deedCategory') ?? '',
          internalStatus: url.searchParams.get('internalStatus') ?? '',
          govtStatus: url.searchParams.get('govtStatus') ?? '',
          sortBy:
            (url.searchParams.get('sortBy') as
              | 'created_at'
              | 'reference_no'
              | 'consideration_paise'
              | null) ?? 'created_at',
          sortDir: (url.searchParams.get('sortDir') as 'asc' | 'desc' | null) ?? 'desc',
        });
        sendJson(res, 200, { transactions });
        return;
      }

      if (url.pathname === '/api/transactions/draft' && method === 'POST') {
        const actor = requireUnlockedSession(authService, req);
        const input = SaveTransactionDraftSchema.parse(await readJsonBody(req));
        sendJson(
          res,
          input.id ? 200 : 201,
          saveTransactionDraft(db, actor, input, effectiveMode === 'demo')
        );
        return;
      }

      const txDetailMatch = url.pathname.match(/^\/api\/transactions\/(\d+)$/);
      if (txDetailMatch && method === 'GET') {
        requireUnlockedSession(authService, req);
        const id = parsePositiveId(txDetailMatch[1]);
        sendJson(res, 200, getTransactionDetail(db, id));
        return;
      }

      const txDupMatch = url.pathname.match(/^\/api\/transactions\/(\d+)\/duplicate$/);
      if (txDupMatch && method === 'POST') {
        const actor = requireUnlockedSession(authService, req);
        const id = parsePositiveId(txDupMatch[1]);
        sendJson(
          res,
          201,
          duplicateTransactionAsDraft(db, actor, id, effectiveMode === 'demo')
        );
        return;
      }

      const txArchiveMatch = url.pathname.match(/^\/api\/transactions\/(\d+)\/archive$/);
      if (txArchiveMatch && method === 'POST') {
        const actor = requireUnlockedSession(authService, req);
        const id = parsePositiveId(txArchiveMatch[1]);
        const { reason } = ReasonSchema.parse(await readJsonBody(req));
        sendJson(res, 200, archiveTransaction(db, actor, id, reason));
        return;
      }

      const txTransitionMatch = url.pathname.match(
        /^\/api\/transactions\/(\d+)\/transition$/
      );
      if (txTransitionMatch && method === 'POST') {
        const actor = requireUnlockedSession(authService, req);
        const id = parsePositiveId(txTransitionMatch[1]);
        const input = InternalTransitionSchema.parse(await readJsonBody(req));
        sendJson(
          res,
          200,
          transitionInternalStatus(db, actor, id, input.toStatus, input.reason)
        );
        return;
      }

      const txApproveMatch = url.pathname.match(
        /^\/api\/transactions\/(\d+)\/approve$/
      );
      if (txApproveMatch && method === 'POST') {
        const actor = requireUnlockedSession(authService, req);
        const id = parsePositiveId(txApproveMatch[1]);
        sendJson(res, 200, approveTransaction(db, actor, id));
        return;
      }

      const txGovtMatch = url.pathname.match(
        /^\/api\/transactions\/(\d+)\/government$/
      );
      if (txGovtMatch && method === 'POST') {
        const actor = requireUnlockedSession(authService, req);
        const id = parsePositiveId(txGovtMatch[1]);
        const input = GovtTrackingUpdateSchema.parse(await readJsonBody(req));
        sendJson(res, 200, updateGovernmentTracking(db, actor, id, input));
        return;
      }

      const txPayMatch = url.pathname.match(/^\/api\/transactions\/(\d+)\/payments$/);
      if (txPayMatch && method === 'POST') {
        const actor = requireUnlockedSession(authService, req);
        const id = parsePositiveId(txPayMatch[1]);
        const input = CreatePaymentSchema.parse(await readJsonBody(req));
        sendJson(res, 201, { payments: addTransactionPayment(db, actor, id, input) });
        return;
      }

      const txAttMatch = url.pathname.match(/^\/api\/transactions\/(\d+)\/attachments$/);
      if (txAttMatch && method === 'POST') {
        const actor = requireUnlockedSession(authService, req);
        const id = parsePositiveId(txAttMatch[1]);
        const input = AttachmentUploadSchema.parse(
          await readJsonBody(req, 16 * 1024 * 1024)
        );
        const masterKey = authService.getMasterKey();
        sendJson(res, 201, {
          attachments: uploadTransactionAttachment(db, paths, masterKey, actor, id, {
            category: input.category,
            originalName: input.originalName,
            mimeType: input.mimeType,
            rawBytes: Buffer.from(input.rawBase64, 'base64'),
          }),
        });
        return;
      }

      const attFileMatch = url.pathname.match(/^\/api\/attachments\/(\d+)\/file$/);
      if (attFileMatch && method === 'GET') {
        requireUnlockedSession(authService, req);
        const attId = parsePositiveId(attFileMatch[1]);
        const masterKey = authService.getMasterKey();
        const fileData = getVerifiedAttachmentBytes(db, paths, masterKey, attId);
        setSecurityHeaders(res);
        res.writeHead(200, {
          'Content-Type': fileData.mimeType,
          'Content-Disposition': `attachment; filename="${fileData.originalName}"`,
          'Cache-Control': 'no-store',
        });
        res.end(fileData.bytes);
        return;
      }

      // --- Documents & Templates ---
      const txDocGenMatch = url.pathname.match(
        /^\/api\/transactions\/(\d+)\/documents\/generate$/
      );
      if (txDocGenMatch && method === 'POST') {
        const actor = requireUnlockedSession(authService, req);
        const id = parsePositiveId(txDocGenMatch[1]);
        const input = GenerateDocumentSchema.parse(await readJsonBody(req));
        const masterKey = authService.getMasterKey();
        const doc = await generateDeedDocument(
          db,
          paths,
          masterKey,
          actor,
          id,
          input,
          effectiveMode === 'demo'
        );
        sendJson(res, 201, { document: doc });
        return;
      }

      const txDocReimportMatch = url.pathname.match(
        /^\/api\/transactions\/(\d+)\/documents\/reimport$/
      );
      if (txDocReimportMatch && method === 'POST') {
        const actor = requireUnlockedSession(authService, req);
        const id = parsePositiveId(txDocReimportMatch[1]);
        const input = ReimportDocxSchema.parse(
          await readJsonBody(req, 16 * 1024 * 1024)
        );
        const masterKey = authService.getMasterKey();
        const doc = reimportEditedDocx(
          db,
          paths,
          masterKey,
          actor,
          id,
          input.originalFilename,
          Buffer.from(input.rawBase64, 'base64'),
          effectiveMode === 'demo'
        );
        sendJson(res, 201, { document: doc });
        return;
      }

      if (url.pathname === '/api/documents' && method === 'GET') {
        requireUnlockedSession(authService, req);
        sendJson(res, 200, { documents: listAllGeneratedDocuments(db) });
        return;
      }

      if (url.pathname === '/api/templates' && method === 'GET') {
        requireUnlockedSession(authService, req);
        sendJson(res, 200, { templates: listTemplates(db) });
        return;
      }

      if (url.pathname === '/api/templates/upload' && method === 'POST') {
        const actor = requireUnlockedSession(authService, req);
        const input = TemplateUploadSchema.parse(
          await readJsonBody(req, 16 * 1024 * 1024)
        );
        const masterKey = authService.getMasterKey();
        sendJson(res, 201, {
          template: uploadDocxTemplate(db, paths, masterKey, actor, {
            name: input.name,
            deedCategory: input.deedCategory,
            paperSize: input.paperSize as PaperSize,
            originalFilename: input.originalFilename,
            rawBuffer: Buffer.from(input.rawBase64, 'base64'),
          }),
        });
        return;
      }

      const docApproveMatch = url.pathname.match(/^\/api\/documents\/(\d+)\/approve$/);
      if (docApproveMatch && method === 'POST') {
        const actor = requireUnlockedSession(authService, req);
        const docId = parsePositiveId(docApproveMatch[1]);
        sendJson(res, 200, { document: approveGeneratedDocument(db, actor, docId) });
        return;
      }

      const docDownloadMatch = url.pathname.match(/^\/api\/documents\/(\d+)\/file$/);
      if (docDownloadMatch && method === 'GET') {
        requireUnlockedSession(authService, req);
        const docId = parsePositiveId(docDownloadMatch[1]);
        const format = url.searchParams.get('format') === 'docx' ? 'docx' : 'pdf';
        const inline = url.searchParams.get('inline') === '1';
        const masterKey = authService.getMasterKey();
        const fileData = getVerifiedDocumentBytes(db, paths, masterKey, docId, format);
        setSecurityHeaders(res);
        res.writeHead(200, {
          'Content-Type': fileData.contentType,
          'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${fileData.filename}"`,
          'X-Content-SHA256': fileData.sha256,
          'Cache-Control': 'no-store',
        });
        res.end(fileData.bytes);
        return;
      }

      // --- Reports & Formula-Safe Exports ---
      if (url.pathname === '/api/reports' && method === 'GET') {
        requireUnlockedSession(authService, req);
        const customerIdParam = url.searchParams.get('customerId');
        const report = generateReportData(db, {
          fromDate: url.searchParams.get('fromDate') ?? '',
          toDate: url.searchParams.get('toDate') ?? '',
          deedCategory: url.searchParams.get('deedCategory') ?? '',
          internalStatus: url.searchParams.get('internalStatus') ?? '',
          govtStatus: url.searchParams.get('govtStatus') ?? '',
          partyQuery: url.searchParams.get('partyQuery') ?? '',
          customerId: customerIdParam ? parsePositiveId(customerIdParam) : undefined,
        });
        sendJson(res, 200, report);
        return;
      }

      if (url.pathname === '/api/reports/export/csv' && method === 'GET') {
        const actor = requireUnlockedSession(authService, req);
        const exported = exportReportCsv(db, actor, {
          fromDate: url.searchParams.get('fromDate') ?? '',
          toDate: url.searchParams.get('toDate') ?? '',
          deedCategory: url.searchParams.get('deedCategory') ?? '',
          internalStatus: url.searchParams.get('internalStatus') ?? '',
          govtStatus: url.searchParams.get('govtStatus') ?? '',
          partyQuery: url.searchParams.get('partyQuery') ?? '',
        });
        setSecurityHeaders(res);
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${exported.filename}"`,
          'Cache-Control': 'no-store',
        });
        res.end(exported.csv);
        return;
      }

      // --- Legacy Import (Section 8A) ---
      if (url.pathname === '/api/import/preview' && method === 'POST') {
        requireUnlockedSession(authService, req);
        const body = ImportRequestSchema.parse(await readJsonBody(req, 8 * 1024 * 1024));
        sendJson(res, 200, previewLegacyImport(db, body.csvText, body.mapping));
        return;
      }

      if (url.pathname === '/api/import/execute' && method === 'POST') {
        const actor = requireUnlockedSession(authService, req);
        const body = ImportRequestSchema.parse(await readJsonBody(req, 8 * 1024 * 1024));
        const masterKey = authService.getMasterKey();
        sendJson(
          res,
          201,
          executeLegacyImport(
            db,
            paths,
            masterKey,
            actor,
            body.csvText,
            body.mapping,
            effectiveMode === 'demo'
          )
        );
        return;
      }

      // --- Backups & Restore ---
      if (url.pathname === '/api/backups' && method === 'GET') {
        requireUnlockedSession(authService, req);
        sendJson(res, 200, { backups: listBackups(db) });
        return;
      }

      if (url.pathname === '/api/backups/create' && method === 'POST') {
        const actor = requireUnlockedSession(authService, req);
        const masterKey = authService.getMasterKey();
        const backup = createVerifiedBackup(db, paths, masterKey, actor, 'manual');
        sendJson(res, 201, { backup });
        return;
      }

      if (url.pathname === '/api/backups/scheduled' && method === 'POST') {
        const actor = requireUnlockedSession(authService, req);
        const masterKey = authService.getMasterKey();
        sendJson(
          res,
          200,
          runScheduledBackupIfDue(db, paths, masterKey, actor, 'scheduled')
        );
        return;
      }

      if (url.pathname === '/api/backups/preview' && method === 'POST') {
        const actor = requireUnlockedSession(authService, req);
        if (actor.role !== 'admin') {
          throw new AuthError('Only an Administrator may preview or restore backups.', 403);
        }
        const body = BackupActionSchema.parse(await readJsonBody(req, 32 * 1024 * 1024));
        const masterKey = authService.getMasterKey();
        if (body.rawBase64) {
          const tempName = `upload-${Date.now()}.pdkbackup`;
          const tempFile = path.join(paths.backupsDir, tempName);
          fs.writeFileSync(tempFile, Buffer.from(body.rawBase64, 'base64'));
          const preview = previewBackupByFilename(
            paths,
            masterKey,
            tempName,
            body.recoveryKey
          );
          sendJson(res, 200, { preview });
          return;
        }
        if (!body.filename) {
          throw new DomainError('Backup filename is required', 400);
        }
        const preview = previewBackupByFilename(
          paths,
          masterKey,
          body.filename,
          body.recoveryKey
        );
        sendJson(res, 200, { preview });
        return;
      }

      if (url.pathname === '/api/backups/restore' && method === 'POST') {
        const actor = requireUnlockedSession(authService, req);
        if (actor.role !== 'admin') {
          throw new AuthError('Only an Administrator may restore backups.', 403);
        }
        const body = BackupActionSchema.parse(await readJsonBody(req, 32 * 1024 * 1024));
        const masterKey = authService.getMasterKey();
        const result = restoreFromBackupFile(
          () => db,
          (newDb) => {
            db = newDb;
            authService.setDb(newDb);
          },
          paths,
          masterKey,
          actor,
          {
            filename: body.filename,
            rawBuffer: body.rawBase64
              ? Buffer.from(body.rawBase64, 'base64')
              : undefined,
            recoveryKey: body.recoveryKey,
          }
        );
        sendJson(res, 200, result);
        return;
      }

      const backupDownloadMatch = url.pathname.match(
        /^\/api\/backups\/([^/]+)\/download$/
      );
      if (backupDownloadMatch && method === 'GET') {
        requireUnlockedSession(authService, req);
        const fileData = getBackupDownloadBytes(
          paths,
          decodeURIComponent(backupDownloadMatch[1])
        );
        setSecurityHeaders(res);
        res.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': `attachment; filename="${fileData.filename}"`,
          'Cache-Control': 'no-store',
        });
        res.end(fileData.bytes);
        return;
      }

      // --- Settings, Users & Audit ---
      if (url.pathname === '/api/settings' && method === 'GET') {
        requireUnlockedSession(authService, req);
        const area = getAreaSettings(db);
        const rows = db
          .prepare(
            "SELECT key, value FROM application_settings WHERE key IN ('office_name', 'ui_theme')"
          )
          .all() as Array<{ key: string; value: string }>;
        const map = new Map(rows.map((r) => [r.key, r.value]));
        sendJson(res, 200, {
          officeName: map.get('office_name') || 'PropertyDesk Office',
          uiTheme: map.get('ui_theme') === 'dark' ? 'dark' : 'light',
          bighaToSqFt: area.bighaToSqFt,
          biswaToSqFt: area.biswaToSqFt,
        });
        return;
      }

      if (url.pathname === '/api/settings' && method === 'PUT') {
        const actor = requireUnlockedSession(authService, req);
        const input = UpdateSettingsSchema.parse(await readJsonBody(req));
        const now = new Date().toISOString();
        const upsert = db.prepare(
          `INSERT INTO application_settings (key, value, updated_at, updated_by)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`
        );
        if (input.uiTheme) {
          upsert.run('ui_theme', input.uiTheme, now, actor.userId);
        }
        if (input.officeName || input.bighaToSqFt || input.biswaToSqFt) {
          if (actor.role !== 'admin') {
            throw new AuthError('Only an Administrator may change office or area conversion settings.', 403);
          }
          if (input.officeName) upsert.run('office_name', input.officeName, now, actor.userId);
          if (input.bighaToSqFt) upsert.run('bigha_to_sqft', input.bighaToSqFt, now, actor.userId);
          if (input.biswaToSqFt) upsert.run('biswa_to_sqft', input.biswaToSqFt, now, actor.userId);
        }
        sendJson(res, 200, { updated: true });
        return;
      }

      if (url.pathname === '/api/users' && method === 'GET') {
        const actor = requireUnlockedSession(authService, req);
        sendJson(res, 200, { users: authService.listUsers(actor) });
        return;
      }

      if (url.pathname === '/api/users' && method === 'POST') {
        const actor = requireUnlockedSession(authService, req);
        const parsed = CreateUserSchema.parse(await readJsonBody(req));
        const created = authService.createUser(actor, parsed);
        sendJson(res, 201, { user: created });
        return;
      }

      if (url.pathname === '/api/audit-logs' && method === 'GET') {
        const actor = requireUnlockedSession(authService, req);
        if (actor.role !== 'admin') {
          throw new AuthError('Administrator permission required', 403);
        }
        sendJson(res, 200, { logs: listRecentAuditLogs(db, 100) });
        return;
      }

      if (url.pathname === '/api/audit-logs/verify' && method === 'GET') {
        const actor = requireUnlockedSession(authService, req);
        if (actor.role !== 'admin') {
          throw new AuthError('Administrator permission required', 403);
        }
        sendJson(res, 200, verifyAuditChain(db));
        return;
      }

      if (url.pathname.startsWith('/api/')) {
        sendJson(res, 404, { error: 'Endpoint not found' });
        return;
      }

      if (method !== 'GET' && method !== 'HEAD') {
        sendJson(res, 405, { error: 'Method not allowed' });
        return;
      }

      serveStaticFile(url.pathname, res);
    } catch (err) {
      if (err instanceof AuthError || err instanceof DomainError) {
        sendJson(res, err.statusCode, { error: err.message });
        return;
      }
      if (err instanceof z.ZodError) {
        const firstMsg = err.issues[0]?.message || 'Invalid request parameters';
        sendJson(res, 400, { error: firstMsg });
        return;
      }
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : 'Internal server error',
      });
    }
  });

  return {
    server,
    db,
    authService,
    close: async () => {
      await new Promise<void>((resolve, reject) => {
        if (!server.listening) {
          resolve();
          return;
        }
        server.close((err) => (err ? reject(err) : resolve()));
      });
      try {
        db.close();
      } catch {
        // Ignore if closed during restore
      }
    },
  };
}

export function createPropertyDeskServer(): http.Server {
  return createPropertyDeskApp().server;
}

if (require.main === module) {
  const { server } = createPropertyDeskApp();
  server.listen(DEFAULT_PORT, HOST, () => {
    console.log(`PropertyDesk local server running at http://${HOST}:${DEFAULT_PORT}`);
  });
}
