import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import { createPropertyDeskApp, ServerBundle } from '../../server/index';
import { sanitizeCsvCell } from '../../server/services/reportService';

function extractCookie(header: string | null): string {
  assert.ok(header, 'Expected Set-Cookie header');
  return header.split(';')[0];
}

describe('Full Product Features (Rules, Payments, Merge, IDs, Templates, Reports, Import)', () => {
  let tempDir = '';
  let bundle: ServerBundle;
  let baseUrl = '';
  let adminCookie = '';
  let operatorCookie = '';

  before(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'propertydesk-full-'));
    bundle = createPropertyDeskApp({
      dataDir: tempDir,
      allowTestKeyFallback: true,
      mode: 'demo',
    });
    await new Promise<void>((resolve) => {
      bundle.server.listen(0, '127.0.0.1', () => {
        const addr = bundle.server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const setupRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'admin',
        fullName: 'Office Admin',
        password: 'AdminPassword#2026',
      }),
    });
    adminCookie = extractCookie(setupRes.headers.get('set-cookie'));

    await fetch(`${baseUrl}/api/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        username: 'op1',
        fullName: 'Desk Operator',
        role: 'operator',
        password: 'OpPassword#2026',
      }),
    });
    const opLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'op1', password: 'OpPassword#2026' }),
    });
    operatorCookie = extractCookie(opLogin.headers.get('set-cookie'));
  });

  after(async () => {
    await bundle.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('enforces versioned rules (no overlap, admin-only) and computes Stamp/TSD/RF/Surcharge/CSI/SI', async () => {
    const opRule = await fetch(`${baseUrl}/api/rules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: operatorCookie },
      body: JSON.stringify({
        ruleName: 'Rogue Rule',
        deedCategory: 'Mortgage',
        effectiveFrom: '2026-04-01',
        stampDutyBps: 200,
        registrationFeeBps: 100,
        sourceReference: 'Test',
      }),
    });
    assert.equal(opRule.status, 403);

    const adminRule = await fetch(`${baseUrl}/api/rules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        ruleName: 'Mortgage Verified Rule',
        deedCategory: 'Mortgage',
        propertyType: 'ALL',
        partyCategory: 'ALL',
        effectiveFrom: '2026-04-01',
        effectiveTo: '2027-03-31',
        stampDutyBps: 200,
        tsdBps: 50,
        registrationFeeBps: 100,
        surchargeBps: 1000,
        csiBps: 200,
        siBps: 100,
        sourceReference: 'Rajasthan Gazette Notification 2026',
        verifiedAt: '2026-04-01',
        isSample: false,
      }),
    });
    assert.equal(adminRule.status, 201);

    // Overlapping date range must be rejected (409)
    const overlapRes = await fetch(`${baseUrl}/api/rules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        ruleName: 'Overlapping Rule',
        deedCategory: 'Mortgage',
        propertyType: 'ALL',
        partyCategory: 'ALL',
        effectiveFrom: '2026-06-01',
        stampDutyBps: 250,
        registrationFeeBps: 100,
        sourceReference: 'Duplicate',
      }),
    });
    assert.equal(overlapRes.status, 409);

    const calcRes = await fetch(`${baseUrl}/api/calculator/calculate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        deedCategory: 'Mortgage',
        propertyType: 'Commercial',
        areaSqFtHundredths: 100000, // 1000 Sq Ft
        sampleRatePerSqFtPaise: 500_000,
        declaredConsiderationPaise: 100_000_000,
        partyCategory: 'Senior Citizen',
        officialPortalFigurePaise: 15_000_000,
      }),
    });
    assert.equal(calcRes.status, 200);
    const calc = ((await calcRes.json()) as {
      calculation: {
        isSampleRate: boolean;
        tsdPaise: number;
        csiPaise: number;
        siPaise: number;
        portalDiscrepancyPaise: number;
      };
    }).calculation;
    assert.equal(calc.isSampleRate, false);
    assert.ok(calc.tsdPaise > 0);
    assert.ok(calc.csiPaise > 0);
    assert.ok(calc.siPaise > 0);
    assert.notEqual(calc.portalDiscrepancyPaise, 0);
  });

  it('handles encrypted masked IDs, admin reveal, duplicate customer merge, payments, duplicate-as-draft, and archive', async () => {
    const c1 = (
      (await fetch(`${baseUrl}/api/customers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({
          fullName: '=CMD("calc")', // Also tests CSV formula injection sanitization later!
          guardianName: 'Mohan Lal',
          mobile: '9811111111',
          address: 'Sector 1',
          district: 'Udaipur',
        }),
      }).then((r) => r.json())) as { customer: { id: number } }
    ).customer;

    const c2 = (
      (await fetch(`${baseUrl}/api/customers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({
          fullName: 'Priya Singh',
          guardianName: 'Rajendra Singh',
          mobile: '9822222222',
          address: 'Sector 2',
          district: 'Udaipur',
        }),
      }).then((r) => r.json())) as { customer: { id: number } }
    ).customer;

    // Store encrypted Aadhaar & verify masking + Admin-only reveal
    const addIdRes = await fetch(`${baseUrl}/api/customers/${c2.id}/identifiers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        idType: 'Aadhaar',
        rawValue: '123456789012',
        collectionPurpose: 'Deed execution identity verification',
      }),
    });
    assert.equal(addIdRes.status, 201);
    const addedId = ((await addIdRes.json()) as {
      identifier: { id: number; maskedValue: string };
    }).identifier;
    assert.equal(addedId.maskedValue, 'XXXX-XXXX-9012');

    const opReveal = await fetch(`${baseUrl}/api/identifiers/${addedId.id}/reveal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: operatorCookie },
      body: JSON.stringify({ reason: 'Checking' }),
    });
    assert.equal(opReveal.status, 403);

    const adminReveal = await fetch(`${baseUrl}/api/identifiers/${addedId.id}/reveal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ reason: 'Deed verification' }),
    });
    assert.equal(adminReveal.status, 200);
    const revealed = (await adminReveal.json()) as { rawValue: string };
    assert.equal(revealed.rawValue, '123456789012');

    // Agricultural property with Bigha unit
    const prop = (
      (await fetch(`${baseUrl}/api/properties`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({
          propertyType: 'Agricultural',
          address: 'Village Bedla',
          district: 'Udaipur',
          khasraNo: '551',
          areaInput: '2',
          areaUnit: 'Bigha',
        }),
      }).then((r) => r.json())) as { property: { id: number; conversionFactorUsed: string } }
    ).property;
    assert.equal(prop.conversionFactorUsed, '27225');

    // Create Power of Attorney transaction, add payment & attachment, duplicate as draft
    const tx = (
      (await fetch(`${baseUrl}/api/transactions/draft`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({
          deedCategory: 'Power of Attorney',
          considerationPaise: 50_000_000,
          parties: [
            { customerId: c1.id, partyRole: 'Owner', ownershipShare: '100%' },
            { customerId: c2.id, partyRole: 'Applicant', ownershipShare: '100%' },
          ],
          propertyIds: [prop.id],
        }),
      }).then((r) => r.json())) as { transaction: { id: number } }
    ).transaction;

    await fetch(`${baseUrl}/api/transactions/${tx.id}/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        paymentType: 'E-Stamp',
        amountPaise: 500_000,
        paymentDate: '2026-12-17',
        paymentMode: 'E-Stamp',
        challanGrnRef: 'ES-9988',
      }),
    });

    await fetch(`${baseUrl}/api/transactions/${tx.id}/government`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        portalName: 'Rajasthan e-Panjiyan',
        govtStatus: 'Submitted Externally',
        crnNumber: 'CRN-POA-1',
        submittedAt: '2026-12-17',
        confirmExternalSubmission: true,
      }),
    });

    // Duplicate as Draft must NOT copy CRN or govtStatus
    const dupRes = await fetch(`${baseUrl}/api/transactions/${tx.id}/duplicate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: '{}',
    });
    assert.equal(dupRes.status, 201);
    const dupTx = (await dupRes.json()) as {
      transaction: { id: number; govtStatus: string; internalStatus: string };
      govtTracking: { crnNumber: string };
      payments: unknown[];
    };
    assert.equal(dupTx.transaction.internalStatus, 'Draft');
    assert.equal(dupTx.transaction.govtStatus, 'Not Submitted');
    assert.equal(dupTx.govtTracking.crnNumber, '');
    assert.equal(dupTx.payments.length, 0);

    // Archive duplicate
    const archRes = await fetch(
      `${baseUrl}/api/transactions/${dupTx.transaction.id}/archive`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({ reason: 'Test duplicate cleanup' }),
      }
    );
    assert.equal(archRes.status, 200);

    // Formula-safe CSV export escapes leading '='
    assert.equal(sanitizeCsvCell('=CMD("calc")'), '"\'=CMD(""calc"")"');
    const csvRes = await fetch(`${baseUrl}/api/reports/export/csv`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes("'=CMD"));

    // Merge c1 into c2
    const mergeRes = await fetch(`${baseUrl}/api/customers/merge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        sourceCustomerId: c1.id,
        targetCustomerId: c2.id,
        confirmMerge: true,
      }),
    });
    assert.equal(mergeRes.status, 200);
  });

  it('validates .docx templates, detects unknown tags, and executes Section 8A CSV import with pre-import backup', async () => {
    // Reject non-.docx
    const badTpl = await fetch(`${baseUrl}/api/templates/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        name: 'Bad Macro',
        deedCategory: 'Lease',
        paperSize: 'A4',
        originalFilename: 'bad.docm',
        rawBase64: Buffer.from('fake').toString('base64'),
      }),
    });
    assert.equal(badTpl.status, 400);

    // Valid .docx with unknown tag
    const doc = new Document({
      sections: [
        {
          children: [
            new Paragraph({
              children: [
                new TextRun('Lease Ref: {{REFERENCE_NO}} Custom: {{MY_UNKNOWN_TAG}}'),
              ],
            }),
          ],
        },
      ],
    });
    const docBuf = await Packer.toBuffer(doc);
    const okTpl = await fetch(`${baseUrl}/api/templates/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        name: 'Lease Custom',
        deedCategory: 'Lease',
        paperSize: 'Legal',
        originalFilename: 'lease.docx',
        rawBase64: docBuf.toString('base64'),
      }),
    });
    assert.equal(okTpl.status, 201);
    const tplJson = (await okTpl.json()) as {
      template: { unknownTags: string[] };
    };
    assert.deepEqual(tplJson.template.unknownTags, ['MY_UNKNOWN_TAG']);

    // Section 8A CSV Legacy Import
    const csv = [
      'Name,Mobile,City,Deed,Amount',
      'Karan Singh,9829099999,Jaipur,Gift Deed,1500000',
      'Bad Row,123,Jaipur,Sale Deed,1000',
    ].join('\n');

    const previewRes = await fetch(`${baseUrl}/api/import/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        csvText: csv,
        mapping: {
          customerName: 'Name',
          mobile: 'Mobile',
          district: 'City',
          deedCategory: 'Deed',
          considerationRupees: 'Amount',
        },
      }),
    });
    assert.equal(previewRes.status, 200);
    const previewJson = (await previewRes.json()) as {
      validCount: number;
      errorCount: number;
    };
    assert.equal(previewJson.validCount, 1);
    assert.equal(previewJson.errorCount, 1);

    const execRes = await fetch(`${baseUrl}/api/import/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        csvText: csv,
        mapping: {
          customerName: 'Name',
          mobile: 'Mobile',
          district: 'City',
          deedCategory: 'Deed',
          considerationRupees: 'Amount',
        },
      }),
    });
    assert.equal(execRes.status, 201);
    const execJson = (await execRes.json()) as {
      importedCount: number;
      preBackupFilename: string;
    };
    assert.equal(execJson.importedCount, 1);
    assert.ok(execJson.preBackupFilename.endsWith('.pdkbackup'));
  });
});
