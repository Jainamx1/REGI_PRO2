import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import type { DatabaseSync } from 'node:sqlite';
import {
  AlignmentType,
  Document,
  Footer,
  Header,
  Packer,
  Paragraph,
  TextRun,
} from 'docx';
import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
import type { PaperSize } from '../../shared/constants/app';
import { formatDateDDMMYYYY } from '../../shared/utils/dates';
import { formatIndianRupeesFromPaise } from '../../shared/utils/money';
import { DataPaths, runInTransaction } from '../db/database';
import { logAuditEvent } from '../security/auditLogger';
import type { SessionRecord } from '../security/authService';
import {
  decryptBytes,
  encryptBytes,
  sha256Hex,
} from '../security/cryptoService';
import { DomainError } from './customerService';
import { getTransactionDetail } from './transactionService';

export const KNOWN_TEMPLATE_TAGS = new Set([
  'REFERENCE_NO',
  'TRANSACTION_DATE',
  'DEED_CATEGORY',
  'SELLER_NAME',
  'SELLER_FATHER_NAME',
  'SELLER_ADDRESS',
  'BUYER_NAME',
  'BUYER_FATHER_NAME',
  'BUYER_ADDRESS',
  'WITNESS_LIST',
  'PROPERTY_TYPE',
  'PROPERTY_ADDRESS',
  'PLOT_OR_KHASRA',
  'PROPERTY_AREA',
  'PROPERTY_VALUE',
  'PROPERTY_VALUE_WORDS',
  'STAMP_DUTY',
  'REGISTRATION_FEE',
  'TOTAL_AMOUNT',
  'BUYERS',
  'SELLERS',
  'WITNESSES',
  'PROPERTIES',
  'NAME',
  'FATHER_NAME',
  'ADDRESS',
  'ROLE',
  'SHARE',
]);

function findEdgeExecutable(): string | null {
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  return candidates.find((p) => fs.existsSync(p)) ?? null;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function buildDefaultTemplateBuffer(deedCategory: string): Promise<Buffer> {
  const p = (text: string, opts?: { align?: typeof AlignmentType[keyof typeof AlignmentType]; size?: number; bold?: boolean; color?: string }) =>
    new Paragraph({
      alignment: opts?.align ?? AlignmentType.LEFT,
      spacing: { after: 150, line: 300 },
      children: [
        new TextRun({
          text,
          font: 'Calibri',
          size: opts?.size ?? 22,
          bold: opts?.bold ?? false,
          color: opts?.color ?? '111827',
        }),
      ],
    });

  const doc = new Document({
    sections: [
      {
        headers: {
          default: new Header({
            children: [
              p('DEMO — NOT FOR REAL USE · SAMPLE TEMPLATE ONLY', {
                align: AlignmentType.CENTER,
                size: 18,
                bold: true,
                color: 'B45309',
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              p('DEMO WATERMARK · PropertyDesk Sample Output · Not Valid For Registration', {
                align: AlignmentType.CENTER,
                size: 18,
                color: '991B1B',
              }),
            ],
          }),
        },
        children: [
          p(`${deedCategory.toUpperCase()} DRAFT (DEMO)`, {
            align: AlignmentType.CENTER,
            size: 30,
            bold: true,
          }),
          p('Reference No.: {{REFERENCE_NO}}    |    Date: {{TRANSACTION_DATE}}', {
            bold: true,
          }),
          p(
            'This {{DEED_CATEGORY}} is executed on {{TRANSACTION_DATE}} by {{SELLER_NAME}} (S/o or W/o {{SELLER_FATHER_NAME}}, residing at {{SELLER_ADDRESS}}) in favour of {{BUYER_NAME}} (S/o or W/o {{BUYER_FATHER_NAME}}, residing at {{BUYER_ADDRESS}}).'
          ),
          p(
            'Property Details: {{PROPERTY_TYPE}}, situated at {{PROPERTY_ADDRESS}}, {{PLOT_OR_KHASRA}}, measuring {{PROPERTY_AREA}}. Valuation/Consideration: {{PROPERTY_VALUE}} ({{PROPERTY_VALUE_WORDS}}).'
          ),
          p('Valuation & Estimated Fee Breakdown (SAMPLE RATES — NOT VERIFIED):', {
            bold: true,
          }),
          p(
            '• Stamp Duty: {{STAMP_DUTY}}\n• Registration Fee: {{REGISTRATION_FEE}}\n• Total Estimated Payable: {{TOTAL_AMOUNT}}'
          ),
          p('Witnesses: {{WITNESS_LIST}}'),
          p('\nFirst Party Signature: __________________       Second Party Signature: __________________'),
        ],
      },
    ],
  });

  return Packer.toBuffer(doc);
}

export function listTemplates(db: DatabaseSync) {
  return db
    .prepare(
      `SELECT id, name, deed_category AS deedCategory, template_version AS templateVersion,
              paper_size AS paperSize, sha256_hash AS sha256Hash, is_active AS isActive,
              created_at AS createdAt
       FROM document_templates
       WHERE is_active = 1
       ORDER BY deed_category ASC, template_version DESC, id DESC`
    )
    .all();
}

export function uploadDocxTemplate(
  db: DatabaseSync,
  paths: DataPaths,
  masterKey: Buffer,
  actor: SessionRecord,
  input: {
    name: string;
    deedCategory: string;
    paperSize: PaperSize;
    originalFilename: string;
    rawBuffer: Buffer;
  }
) {
  if (actor.role !== 'admin') {
    throw new DomainError('Only an Administrator may upload document templates.', 403);
  }
  const ext = path.extname(input.originalFilename).toLowerCase();
  if (ext !== '.docx') {
    throw new DomainError(
      'Only .docx templates are accepted. Macro-enabled (.docm) and other files are rejected.',
      400
    );
  }

  let docXml = '';
  try {
    const zip = new PizZip(input.rawBuffer);
    if (zip.file('word/vbaProject.bin')) {
      throw new DomainError('Macro-enabled files are rejected for security.', 400);
    }
    docXml = zip.file('word/document.xml')?.asText() ?? '';
  } catch (err) {
    if (err instanceof DomainError) throw err;
    throw new DomainError('Invalid or corrupted .docx file.', 400);
  }

  if (!docXml) {
    throw new DomainError('Invalid .docx archive (missing word/document.xml).', 400);
  }

  // Detect placeholders and report unknown tags
  const foundTags = Array.from(
    new Set(
      (docXml.match(/\{\{[#/]?([A-Z0-9_]+)\}\}/g) ?? []).map((t) =>
        t.replace(/^\{\{[#/]?/, '').replace(/\}\}$/, '')
      )
    )
  );
  const unknownTags = foundTags.filter((tag) => !KNOWN_TEMPLATE_TAGS.has(tag));

  const sha256Hash = sha256Hex(input.rawBuffer);
  const fileUuid = `${crypto.randomUUID()}.docx.enc`;
  fs.writeFileSync(
    path.join(paths.vaultTemplatesDir, fileUuid),
    encryptBytes(input.rawBuffer, masterKey)
  );

  const now = new Date().toISOString();
  let newId = 0;

  runInTransaction(db, () => {
    const verRow = db
      .prepare(
        'SELECT IFNULL(MAX(template_version), 0) AS max_ver FROM document_templates WHERE deed_category = ?'
      )
      .get(input.deedCategory) as { max_ver: number };
    const nextVer = verRow.max_ver + 1;

    db.prepare(
      'UPDATE document_templates SET is_active = 0 WHERE deed_category = ? AND is_active = 1'
    ).run(input.deedCategory);

    const res = db
      .prepare(
        `INSERT INTO document_templates
          (name, deed_category, template_version, file_uuid, sha256_hash, paper_size, is_active, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`
      )
      .run(
        input.name,
        input.deedCategory,
        nextVer,
        fileUuid,
        sha256Hash,
        input.paperSize,
        actor.userId,
        now
      );
    newId = Number(res.lastInsertRowid);

    logAuditEvent(db, {
      userId: actor.userId,
      username: actor.username,
      action: 'TEMPLATE_UPLOADED',
      entityType: 'document_template',
      entityId: newId,
      details: {
        deedCategory: input.deedCategory,
        templateVersion: nextVer,
        unknownTags,
      },
    });
  });

  return {
    id: newId,
    name: input.name,
    deedCategory: input.deedCategory,
    unknownTags,
  };
}

export function listAllGeneratedDocuments(db: DatabaseSync) {
  return db
    .prepare(
      `SELECT gd.id, gd.transaction_id AS transactionId, t.reference_no AS referenceNo,
              t.deed_category AS deedCategory, gd.doc_version AS docVersion,
              gd.template_version AS templateVersion, gd.paper_size AS paperSize,
              gd.docx_sha256 AS docxSha256, gd.pdf_sha256 AS pdfSha256,
              gd.approval_status AS approvalStatus, gd.approved_at AS approvedAt,
              gd.mismatch_warning AS mismatchWarning,
              gd.is_demo AS isDemo, gd.created_at AS createdAt,
              IFNULL(u.full_name, 'System') AS generatedByName
       FROM generated_documents gd
       JOIN transactions t ON t.id = gd.transaction_id
       LEFT JOIN users u ON u.id = gd.generated_by
       WHERE t.archived_at IS NULL
       ORDER BY gd.created_at DESC, gd.id DESC`
    )
    .all();
}

export async function generateDeedDocument(
  db: DatabaseSync,
  paths: DataPaths,
  masterKey: Buffer,
  actor: SessionRecord,
  txId: number,
  options: { paperSize: PaperSize; topMarginMm: number; templateId?: number },
  isDemoMode: boolean
) {
  const detail = getTransactionDetail(db, txId);
  const allParties = detail.parties as Array<{
    partyRole: string;
    fullName: string;
    guardianName: string;
    address: string;
    district: string;
    ownershipShare: string;
  }>;

  // Support Sale Deed Buyer/Seller OR general party roles (Mortgagor/Mortgagee, Applicant/Owner, etc.)
  const firstParties = allParties.filter((p) =>
    ['Seller', 'Mortgagor', 'Owner'].includes(p.partyRole)
  );
  const secondParties = allParties.filter((p) =>
    ['Buyer', 'Mortgagee', 'Applicant', 'Other'].includes(p.partyRole)
  );
  const witnesses = allParties.filter((p) => p.partyRole === 'Witness');

  const sellers = firstParties.length > 0 ? firstParties : allParties.slice(0, 1);
  const buyers =
    secondParties.length > 0
      ? secondParties
      : allParties.length > 1
      ? allParties.slice(1)
      : [];

  if (sellers.length === 0 || buyers.length === 0) {
    throw new DomainError(
      'Cannot generate document: at least two parties (e.g., Seller & Buyer) are required.',
      400
    );
  }
  if (detail.properties.length === 0) {
    throw new DomainError(
      'Cannot generate document: at least one Property must be attached.',
      400
    );
  }
  if (!detail.calculation) {
    throw new DomainError(
      'Cannot generate document: please calculate and save fees first.',
      400
    );
  }

  const props = detail.properties as Array<{
    propertyType: string;
    address: string;
    district: string;
    khasraNo: string;
    plotNo: string;
    areaSqFtHundredths: number;
  }>;
  const primaryProp = props[0];

  const calc = detail.calculation as {
    calculatedValuationPaise: number;
    stampDutyPaise: number;
    registrationFeePaise: number;
    surchargePaise: number;
    totalPayablePaise: number;
    totalInEnglishWords: string;
  };

  const sqFtStr = (primaryProp.areaSqFtHundredths / 100).toFixed(2);
  const sqMStr = (
    Math.round((primaryProp.areaSqFtHundredths * 10000) / 107639) / 100
  ).toFixed(2);

  const mergeData = {
    REFERENCE_NO: detail.transaction.referenceNo,
    TRANSACTION_DATE: formatDateDDMMYYYY(detail.transaction.createdAt),
    DEED_CATEGORY: detail.transaction.deedCategory,
    SELLER_NAME: sellers.map((s) => s.fullName).join(', '),
    SELLER_FATHER_NAME: sellers.map((s) => s.guardianName).join(', '),
    SELLER_ADDRESS: sellers.map((s) => `${s.address}, ${s.district}`).join(' | '),
    BUYER_NAME: buyers.map((b) => b.fullName).join(', '),
    BUYER_FATHER_NAME: buyers.map((b) => b.guardianName).join(', '),
    BUYER_ADDRESS: buyers.map((b) => `${b.address}, ${b.district}`).join(' | '),
    WITNESS_LIST:
      witnesses.length > 0
        ? witnesses.map((w) => `${w.fullName} (S/o ${w.guardianName})`).join(', ')
        : '__________________, __________________',
    PROPERTY_TYPE: props.map((p) => p.propertyType).join(', '),
    PROPERTY_ADDRESS: props.map((p) => `${p.address}, ${p.district}`).join(' | '),
    PLOT_OR_KHASRA:
      [
        primaryProp.plotNo && `Plot ${primaryProp.plotNo}`,
        primaryProp.khasraNo && `Khasra ${primaryProp.khasraNo}`,
      ]
        .filter(Boolean)
        .join(' / ') || 'N/A',
    PROPERTY_AREA: `${sqFtStr} Sq. Ft. (${sqMStr} Sq. M.)`,
    PROPERTY_VALUE: formatIndianRupeesFromPaise(calc.calculatedValuationPaise),
    PROPERTY_VALUE_WORDS: calc.totalInEnglishWords,
    STAMP_DUTY: formatIndianRupeesFromPaise(calc.stampDutyPaise),
    REGISTRATION_FEE: formatIndianRupeesFromPaise(calc.registrationFeePaise),
    TOTAL_AMOUNT: formatIndianRupeesFromPaise(calc.totalPayablePaise),
    BUYERS: buyers.map((b) => ({
      NAME: b.fullName,
      FATHER_NAME: b.guardianName,
      ADDRESS: `${b.address}, ${b.district}`,
      ROLE: b.partyRole,
      SHARE: b.ownershipShare,
    })),
    SELLERS: sellers.map((s) => ({
      NAME: s.fullName,
      FATHER_NAME: s.guardianName,
      ADDRESS: `${s.address}, ${s.district}`,
      ROLE: s.partyRole,
      SHARE: s.ownershipShare,
    })),
    WITNESSES: witnesses.map((w) => ({
      NAME: w.fullName,
      FATHER_NAME: w.guardianName,
      ADDRESS: `${w.address}, ${w.district}`,
      ROLE: w.partyRole,
    })),
    PROPERTIES: props.map((p) => ({
      PROPERTY_TYPE: p.propertyType,
      PROPERTY_ADDRESS: `${p.address}, ${p.district}`,
      PLOT_OR_KHASRA: p.plotNo || p.khasraNo || 'N/A',
    })),
  };

  // Pick custom uploaded template if present, else Sale Deed sample or dynamic category template
  const tplRow = (
    options.templateId
      ? db
          .prepare('SELECT id, template_version, file_uuid FROM document_templates WHERE id = ?')
          .get(options.templateId)
      : db
          .prepare(
            'SELECT id, template_version, file_uuid FROM document_templates WHERE deed_category = ? AND is_active = 1 ORDER BY id DESC LIMIT 1'
          )
          .get(detail.transaction.deedCategory)
  ) as { id: number; template_version: number; file_uuid: string } | undefined;

  let templateBuffer: Buffer;
  let usedTemplateId: number | null = null;
  let usedTemplateVer = 1;

  if (tplRow) {
    const encPath = path.join(paths.vaultTemplatesDir, path.basename(tplRow.file_uuid));
    templateBuffer = decryptBytes(fs.readFileSync(encPath), masterKey);
    usedTemplateId = tplRow.id;
    usedTemplateVer = tplRow.template_version;
  } else if (
    detail.transaction.deedCategory === 'Sale Deed' &&
    fs.existsSync(path.join(process.cwd(), 'templates', 'sample', 'sale_deed_demo.docx'))
  ) {
    templateBuffer = fs.readFileSync(
      path.join(process.cwd(), 'templates', 'sample', 'sale_deed_demo.docx')
    );
  } else {
    templateBuffer = await buildDefaultTemplateBuffer(detail.transaction.deedCategory);
  }

  const zip = new PizZip(templateBuffer);
  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    delimiters: { start: '{{', end: '}}' },
  });
  doc.render(mergeData);

  const docxBuffer = doc.getZip().generate({ type: 'nodebuffer' });
  const xmlText = new PizZip(docxBuffer).file('word/document.xml')?.asText() ?? '';
  const leftovers = xmlText.match(/\{\{[^}]+\}\}/g) ?? [];
  if (leftovers.length > 0) {
    throw new DomainError(
      `Template contains unreplaced placeholders: ${leftovers.join(', ')}`,
      400
    );
  }

  const docxSha256 = sha256Hex(docxBuffer);
  const docxUuid = `${crypto.randomUUID()}.docx.enc`;
  fs.writeFileSync(
    path.join(paths.vaultDocsDir, docxUuid),
    encryptBytes(docxBuffer, masterKey)
  );

  const pdfUuid = `${crypto.randomUUID()}.pdf.enc`;
  let pdfSha256 = '';
  const sessionTempDir = path.join(paths.tempDir, `doc-${crypto.randomUUID()}`);
  fs.mkdirSync(sessionTempDir, { recursive: true });

  try {
    const htmlPath = path.join(sessionTempDir, 'deed.html');
    const pdfOutPath = path.join(sessionTempDir, 'deed.pdf');
    const fontPath = path
      .join(
        process.cwd(),
        'node_modules',
        '@fontsource',
        'inter',
        'files',
        'inter-latin-400-normal.woff2'
      )
      .replace(/\\/g, '/');

    const watermarkHtml = isDemoMode
      ? `<div class="watermark">DEMO - NOT FOR REAL USE</div>
         <div class="banner">DEMO — NOT FOR REAL USE · SAMPLE RATES — NOT VERIFIED</div>`
      : '';

    const pageCssSize = options.paperSize === 'Legal' ? 'legal portrait' : 'A4 portrait';
    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>
    @font-face {
      font-family: 'InterLocal';
      src: url('file:///${fontPath}') format('woff2');
    }
    @page {
      size: ${pageCssSize};
      margin: ${options.topMarginMm}mm 20mm 20mm 20mm;
    }
    body {
      font-family: 'InterLocal', 'Calibri', 'Segoe UI', sans-serif;
      font-size: 11.5pt;
      line-height: 1.7;
      color: #111827;
      position: relative;
    }
    .watermark {
      position: fixed;
      top: 42%;
      left: 10%;
      transform: rotate(-30deg);
      font-size: 42pt;
      font-weight: bold;
      color: rgba(180, 83, 9, 0.14);
      pointer-events: none;
    }
    .banner {
      text-align: center;
      font-size: 9.5pt;
      font-weight: bold;
      color: #92400e;
      border-bottom: 1px solid #d97706;
      padding-bottom: 4px;
      margin-bottom: 14px;
    }
    h1 { text-align: center; font-size: 16pt; margin: 10px 0 14px; }
    .meta { font-weight: bold; margin-bottom: 12px; }
    .box { border: 1px solid #cbd5e1; padding: 10px 14px; background: #f8fafc; margin: 12px 0; }
    .sigs { margin-top: 36px; display: flex; justify-content: space-between; }
    .footer-note { margin-top: 28px; font-size: 9pt; color: #64748b; text-align: center; }
  </style>
</head>
<body>
  ${watermarkHtml}
  <h1>${escapeHtml(detail.transaction.deedCategory.toUpperCase())} DRAFT${isDemoMode ? ' (DEMO)' : ''}</h1>
  <div class="meta">Reference No.: ${escapeHtml(mergeData.REFERENCE_NO)} &nbsp;|&nbsp; Date: ${escapeHtml(mergeData.TRANSACTION_DATE)}</div>
  <p>This <strong>${escapeHtml(mergeData.DEED_CATEGORY)}</strong> is executed on ${escapeHtml(mergeData.TRANSACTION_DATE)} by <strong>${escapeHtml(mergeData.SELLER_NAME)}</strong>, S/o or W/o ${escapeHtml(mergeData.SELLER_FATHER_NAME)}, residing at ${escapeHtml(mergeData.SELLER_ADDRESS)} (First Party) in favour of <strong>${escapeHtml(mergeData.BUYER_NAME)}</strong>, S/o or W/o ${escapeHtml(mergeData.BUYER_FATHER_NAME)}, residing at ${escapeHtml(mergeData.BUYER_ADDRESS)} (Second Party).</p>
  <p>Property Description: <strong>${escapeHtml(mergeData.PROPERTY_TYPE)}</strong>, situated at ${escapeHtml(mergeData.PROPERTY_ADDRESS)}, ${escapeHtml(mergeData.PLOT_OR_KHASRA)}, measuring <strong>${escapeHtml(mergeData.PROPERTY_AREA)}</strong>. Valuation/Consideration: <strong>${escapeHtml(mergeData.PROPERTY_VALUE)}</strong> (${escapeHtml(calc.totalInEnglishWords)}).</p>
  <div class="box">
    <strong>Valuation &amp; Fee Breakdown:</strong><br/>
    • Stamp Duty (Estimate): ${escapeHtml(mergeData.STAMP_DUTY)}<br/>
    • Registration Fee (Estimate): ${escapeHtml(mergeData.REGISTRATION_FEE)}<br/>
    • Surcharge (Estimate): ${escapeHtml(formatIndianRupeesFromPaise(calc.surchargePaise))}<br/>
    • Total Estimated Payable: <strong>${escapeHtml(mergeData.TOTAL_AMOUNT)}</strong>
  </div>
  <p><strong>Witnesses:</strong> ${escapeHtml(mergeData.WITNESS_LIST)}</p>
  <div class="sigs">
    <div>First Party Signature: __________________</div>
    <div>Second Party Signature: __________________</div>
  </div>
  <div class="footer-note">Paper Size: ${escapeHtml(options.paperSize)} · Top Margin: ${options.topMarginMm}mm · Estimate — Verify on Official e-Panjiyan Portal</div>
</body>
</html>`;

    fs.writeFileSync(htmlPath, html, 'utf8');
    const edgeExe = findEdgeExecutable();
    if (!edgeExe) {
      throw new DomainError('Microsoft Edge executable not found for PDF rendering', 500);
    }

    execFileSync(
      edgeExe,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-pdf-header-footer',
        `--print-to-pdf=${pdfOutPath}`,
        `file:///${htmlPath.replace(/\\/g, '/')}`,
      ],
      { stdio: 'pipe', timeout: 30000 }
    );

    const pdfBuffer = fs.readFileSync(pdfOutPath);
    pdfSha256 = sha256Hex(pdfBuffer);
    fs.writeFileSync(
      path.join(paths.vaultDocsDir, pdfUuid),
      encryptBytes(pdfBuffer, masterKey)
    );
  } finally {
    fs.rmSync(sessionTempDir, { recursive: true, force: true });
  }

  const now = new Date().toISOString();
  let newDocId = 0;

  runInTransaction(db, () => {
    const verRow = db
      .prepare(
        'SELECT IFNULL(MAX(doc_version), 0) AS max_ver FROM generated_documents WHERE transaction_id = ?'
      )
      .get(txId) as { max_ver: number };
    const nextVersion = verRow.max_ver + 1;

    db.prepare(
      "UPDATE generated_documents SET approval_status = 'Superseded', updated_at = ? WHERE transaction_id = ? AND approval_status = 'Draft'"
    ).run(now, txId);

    const res = db
      .prepare(
        `INSERT INTO generated_documents
          (transaction_id, template_id, template_version, doc_version, paper_size,
           docx_vault_uuid, pdf_vault_uuid, docx_sha256, pdf_sha256, approval_status,
           is_demo, generated_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Draft', ?, ?, ?, ?)`
      )
      .run(
        txId,
        usedTemplateId,
        usedTemplateVer,
        nextVersion,
        options.paperSize,
        docxUuid,
        pdfUuid,
        docxSha256,
        pdfSha256,
        isDemoMode ? 1 : 0,
        actor.userId,
        now,
        now
      );
    newDocId = Number(res.lastInsertRowid);

    db.prepare(
      'UPDATE transaction_documents SET is_current = 0 WHERE transaction_id = ?'
    ).run(txId);
    db.prepare(
      'INSERT INTO transaction_documents (transaction_id, generated_document_id, is_current, created_at) VALUES (?, ?, 1, ?)'
    ).run(txId, newDocId, now);

    if (detail.transaction.internalStatus === 'Approved') {
      db.prepare(
        "UPDATE transactions SET internal_status = 'Documents Generated', version = version + 1, updated_at = ? WHERE id = ?"
      ).run(now, txId);
      db.prepare(
        `INSERT INTO transaction_status_history
          (transaction_id, status_domain, from_status, to_status, reason, changed_by, changed_at)
         VALUES (?, 'internal', 'Approved', 'Documents Generated', ?, ?, ?)`
      ).run(txId, `Generated document v${nextVersion}`, actor.userId, now);
    }

    logAuditEvent(db, {
      userId: actor.userId,
      username: actor.username,
      action: 'DOCUMENT_GENERATED',
      entityType: 'document',
      entityId: newDocId,
      details: {
        transactionId: txId,
        deedCategory: detail.transaction.deedCategory,
        docVersion: nextVersion,
        paperSize: options.paperSize,
        docxSha256,
        pdfSha256,
      },
    });
  });

  return db
    .prepare(
      `SELECT id, transaction_id AS transactionId, doc_version AS docVersion,
              template_version AS templateVersion, paper_size AS paperSize,
              docx_sha256 AS docxSha256, pdf_sha256 AS pdfSha256,
              approval_status AS approvalStatus, approved_at AS approvedAt,
              mismatch_warning AS mismatchWarning,
              is_demo AS isDemo, created_at AS createdAt
       FROM generated_documents WHERE id = ?`
    )
    .get(newDocId);
}

export function reimportEditedDocx(
  db: DatabaseSync,
  paths: DataPaths,
  masterKey: Buffer,
  actor: SessionRecord,
  txId: number,
  originalFilename: string,
  rawBuffer: Buffer,
  isDemoMode: boolean
) {
  const ext = path.extname(originalFilename).toLowerCase();
  if (ext !== '.docx') {
    throw new DomainError('Only .docx files may be re-imported.', 400);
  }

  let docXml = '';
  try {
    const zip = new PizZip(rawBuffer);
    if (zip.file('word/vbaProject.bin')) {
      throw new DomainError('Macro-enabled files are rejected.', 400);
    }
    docXml = zip.file('word/document.xml')?.asText() ?? '';
  } catch (err) {
    if (err instanceof DomainError) throw err;
    throw new DomainError('Invalid .docx file.', 400);
  }

  const detail = getTransactionDetail(db, txId);
  const partyNames = (detail.parties as Array<{ fullName: string }>).map(
    (p) => p.fullName
  );
  const missingNames = partyNames.filter((name) => !docXml.includes(name));
  const mismatchWarning =
    missingNames.length > 0
      ? `Edited DOCX no longer contains party name(s): ${missingNames.join(', ')}. Please verify before approval.`
      : null;

  const docxSha256 = sha256Hex(rawBuffer);
  const docxUuid = `${crypto.randomUUID()}.docx.enc`;
  fs.writeFileSync(
    path.join(paths.vaultDocsDir, docxUuid),
    encryptBytes(rawBuffer, masterKey)
  );

  const now = new Date().toISOString();
  let newDocId = 0;
  runInTransaction(db, () => {
    const verRow = db
      .prepare(
        'SELECT IFNULL(MAX(doc_version), 0) AS max_ver FROM generated_documents WHERE transaction_id = ?'
      )
      .get(txId) as { max_ver: number };
    const nextVersion = verRow.max_ver + 1;

    const res = db
      .prepare(
        `INSERT INTO generated_documents
          (transaction_id, template_id, template_version, doc_version, paper_size,
           docx_vault_uuid, pdf_vault_uuid, docx_sha256, pdf_sha256, approval_status,
           mismatch_warning, is_demo, generated_by, created_at, updated_at)
         VALUES (?, NULL, 1, ?, 'A4', ?, NULL, ?, NULL, 'Draft', ?, ?, ?, ?, ?)`
      )
      .run(
        txId,
        nextVersion,
        docxUuid,
        docxSha256,
        mismatchWarning,
        isDemoMode ? 1 : 0,
        actor.userId,
        now,
        now
      );
    newDocId = Number(res.lastInsertRowid);

    logAuditEvent(db, {
      userId: actor.userId,
      username: actor.username,
      action: 'DOCUMENT_REIMPORTED',
      entityType: 'document',
      entityId: newDocId,
      details: { transactionId: txId, docVersion: nextVersion, mismatchWarning },
    });
  });

  return db
    .prepare(
      `SELECT id, transaction_id AS transactionId, doc_version AS docVersion,
              paper_size AS paperSize, docx_sha256 AS docxSha256,
              approval_status AS approvalStatus, mismatch_warning AS mismatchWarning,
              created_at AS createdAt
       FROM generated_documents WHERE id = ?`
    )
    .get(newDocId);
}

export function getVerifiedDocumentBytes(
  db: DatabaseSync,
  paths: DataPaths,
  masterKey: Buffer,
  docId: number,
  format: 'docx' | 'pdf'
): { bytes: Buffer; filename: string; contentType: string; sha256: string } {
  const row = db
    .prepare(
      `SELECT gd.*, t.reference_no, t.deed_category
       FROM generated_documents gd
       JOIN transactions t ON t.id = gd.transaction_id
       WHERE gd.id = ?`
    )
    .get(docId) as
    | {
        id: number;
        doc_version: number;
        docx_vault_uuid: string;
        pdf_vault_uuid: string | null;
        docx_sha256: string;
        pdf_sha256: string | null;
        reference_no: string;
        deed_category: string;
      }
    | undefined;

  if (!row) {
    throw new DomainError('Document not found', 404);
  }

  const vaultUuid = format === 'docx' ? row.docx_vault_uuid : row.pdf_vault_uuid;
  const expectedHash = format === 'docx' ? row.docx_sha256 : row.pdf_sha256;

  if (!vaultUuid || !expectedHash) {
    throw new DomainError(`Requested ${format.toUpperCase()} file is not available`, 404);
  }

  const vaultDir = path.resolve(paths.vaultDocsDir);
  const resolved = path.resolve(vaultDir, path.basename(vaultUuid));
  if (!resolved.startsWith(vaultDir) || !fs.existsSync(resolved)) {
    throw new DomainError('Stored document file is missing from vault', 404);
  }

  const decrypted = decryptBytes(fs.readFileSync(resolved), masterKey);
  const actualHash = sha256Hex(decrypted);
  if (actualHash !== expectedHash) {
    throw new DomainError(
      'Document integrity check failed (SHA-256 mismatch). File may be tampered or corrupted.',
      500
    );
  }

  const safeRef = row.reference_no.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeCat = row.deed_category.replace(/[^a-zA-Z0-9]+/g, '');
  return {
    bytes: decrypted,
    filename: `${safeRef}_${safeCat}_v${row.doc_version}.${format}`,
    contentType:
      format === 'docx'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'application/pdf',
    sha256: actualHash,
  };
}

export function approveGeneratedDocument(
  db: DatabaseSync,
  actor: SessionRecord,
  docId: number
) {
  const row = db
    .prepare('SELECT id, transaction_id, approval_status, doc_version FROM generated_documents WHERE id = ?')
    .get(docId) as
    | { id: number; transaction_id: number; approval_status: string; doc_version: number }
    | undefined;
  if (!row) {
    throw new DomainError('Document not found', 404);
  }
  if (row.approval_status === 'Approved') {
    throw new DomainError('This document version is already approved', 400);
  }

  const now = new Date().toISOString();
  runInTransaction(db, () => {
    db.prepare(
      "UPDATE generated_documents SET approval_status = 'Approved', approved_at = ?, approved_by = ?, updated_at = ? WHERE id = ?"
    ).run(now, actor.userId, now, docId);

    logAuditEvent(db, {
      userId: actor.userId,
      username: actor.username,
      action: 'DOCUMENT_APPROVED',
      entityType: 'document',
      entityId: docId,
      details: { transactionId: row.transaction_id, docVersion: row.doc_version },
    });
  });

  return db
    .prepare(
      `SELECT id, transaction_id AS transactionId, doc_version AS docVersion,
              template_version AS templateVersion, paper_size AS paperSize,
              docx_sha256 AS docxSha256, pdf_sha256 AS pdfSha256,
              approval_status AS approvalStatus, approved_at AS approvedAt,
              mismatch_warning AS mismatchWarning,
              is_demo AS isDemo, created_at AS createdAt
       FROM generated_documents WHERE id = ?`
    )
    .get(docId);
}
