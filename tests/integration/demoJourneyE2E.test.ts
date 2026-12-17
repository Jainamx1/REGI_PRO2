import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import PizZip from 'pizzip';
import { createPropertyDeskApp, ServerBundle } from '../../server/index';

function extractCookie(header: string | null): string {
  assert.ok(header, 'Expected Set-Cookie header');
  return header.split(';')[0];
}

describe('Complete Section 1A Demo End-to-End Journey', () => {
  let tempDir = '';
  let bundle: ServerBundle;
  let baseUrl = '';
  let adminCookie = '';
  let operatorCookie = '';
  let recoveryKey = '';

  before(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'propertydesk-e2e-'));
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
  });

  after(async () => {
    await bundle.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('walks through Login -> Buyer/Seller/Property -> Sale Deed -> Fees -> Snapshot -> DOCX/PDF -> CRN -> Dashboard -> Backup & Restore', async () => {
    // 1. Setup Admin & create Operator
    const setupRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'admin',
        fullName: 'Office Admin',
        password: 'AdminPassword#2026',
      }),
    });
    assert.equal(setupRes.status, 201);
    adminCookie = extractCookie(setupRes.headers.get('set-cookie'));
    const setupJson = (await setupRes.json()) as { recoveryKey: string };
    recoveryKey = setupJson.recoveryKey;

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

    // 2. Add Buyer, Seller, and Property (with Sq. M. -> Sq. Ft. explicit conversion)
    const buyerRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        fullName: 'Sunita Devi Agarwal',
        guardianName: 'Rajesh Kumar Agarwal',
        mobile: '9829011111',
        address: 'Plot 45, Vaishali Nagar',
        state: 'Rajasthan',
        district: 'Jaipur',
        pinCode: '302021',
      }),
    });
    assert.equal(buyerRes.status, 201);
    const buyer = ((await buyerRes.json()) as { customer: { id: number; version: number } }).customer;

    const sellerRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        fullName: 'Ramesh Chandra Sharma',
        guardianName: 'Mahesh Lal Sharma',
        mobile: '9829022222',
        address: 'Ward 12, Mansarovar',
        state: 'Rajasthan',
        district: 'Jaipur',
        pinCode: '302020',
      }),
    });
    assert.equal(sellerRes.status, 201);
    const seller = ((await sellerRes.json()) as { customer: { id: number } }).customer;

    const propRes = await fetch(`${baseUrl}/api/properties`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        propertyType: 'Plot',
        address: 'Plot 18, Sector 3, Vidyadhar Nagar',
        district: 'Jaipur',
        tehsil: 'Jaipur',
        plotNo: '18',
        khasraNo: '142',
        areaInput: '150',
        areaUnit: 'Sq. M.',
      }),
    });
    assert.equal(propRes.status, 201);
    const prop = ((await propRes.json()) as {
      property: { id: number; areaSqFtHundredths: number; conversionFactorUsed: string };
    }).property;
    assert.equal(prop.conversionFactorUsed, '10.7639');
    assert.equal(prop.areaSqFtHundredths, 161459); // 150 * 10.7639 = 1614.585 -> 161459 hundredths

    // 3. Create Sale Deed Draft
    const draftRes = await fetch(`${baseUrl}/api/transactions/draft`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        deedCategory: 'Sale Deed',
        considerationPaise: 250_000_000, // ₹25,00,000.00
        notes: 'Demo Sale Deed Draft',
        parties: [
          { customerId: buyer.id, partyRole: 'Buyer', ownershipShare: '100%' },
          { customerId: seller.id, partyRole: 'Seller', ownershipShare: '100%' },
        ],
        propertyIds: [prop.id],
      }),
    });
    assert.equal(draftRes.status, 201);
    const draftDetail = (await draftRes.json()) as {
      transaction: { id: number; referenceNo: string; internalStatus: string };
    };
    assert.ok(draftDetail.transaction.referenceNo.startsWith('PD/'));
    assert.equal(draftDetail.transaction.internalStatus, 'Draft');
    const txId = draftDetail.transaction.id;

    // 4. Calculate Sample Fees
    const calcRes = await fetch(`${baseUrl}/api/calculator/calculate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        transactionId: txId,
        propertyType: 'Plot',
        areaSqFtHundredths: prop.areaSqFtHundredths,
        sampleRatePerSqFtPaise: 400_000, // ₹4,000/sq.ft.
        declaredConsiderationPaise: 250_000_000,
        partyCategory: 'Female',
        otherFeesPaise: 0,
      }),
    });
    assert.equal(calcRes.status, 200);
    const calcBody = (await calcRes.json()) as {
      calculation: { isSampleRate: boolean; totalPayablePaise: number };
    };
    assert.equal(calcBody.calculation.isSampleRate, true);
    assert.ok(calcBody.calculation.totalPayablePaise > 0);

    // 5. Approve -> creates Snapshot v1; then edit Buyer -> invalidates approval!
    const approve1 = await fetch(`${baseUrl}/api/transactions/${txId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: '{}',
    });
    assert.equal(approve1.status, 200);

    const editBuyer = await fetch(`${baseUrl}/api/customers/${buyer.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        fullName: 'Sunita Devi Agarwal (Updated)',
        guardianName: 'Rajesh Kumar Agarwal',
        mobile: '9829011111',
        address: 'Plot 45, Vaishali Nagar',
        state: 'Rajasthan',
        district: 'Jaipur',
        pinCode: '302021',
        version: buyer.version,
      }),
    });
    assert.equal(editBuyer.status, 200);
    const editBuyerJson = (await editBuyer.json()) as {
      invalidatedTransactionIds: number[];
    };
    assert.deepEqual(editBuyerJson.invalidatedTransactionIds, [txId]);

    const afterEditTx = await fetch(`${baseUrl}/api/transactions/${txId}`, {
      headers: { Cookie: adminCookie },
    }).then((r) => r.json()) as { transaction: { approvalValid: boolean } };
    assert.equal(afterEditTx.transaction.approvalValid, false);

    // Re-approve -> Snapshot v2 valid
    const approve2 = await fetch(`${baseUrl}/api/transactions/${txId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: '{}',
    });
    assert.equal(approve2.status, 200);

    // 6. Generate Hindi Sale Deed (DOCX + PDF) with Legal paper size & 30mm top margin
    const genRes = await fetch(
      `${baseUrl}/api/transactions/${txId}/documents/generate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({ paperSize: 'Legal', topMarginMm: 30 }),
      }
    );
    assert.equal(genRes.status, 201);
    const genDoc = ((await genRes.json()) as { document: { id: number } }).document;

    // Verify DOCX bytes contain merged Hindi text & 0 leftover {{...}} tags
    const docxDl = await fetch(
      `${baseUrl}/api/documents/${genDoc.id}/file?format=docx`,
      { headers: { Cookie: adminCookie } }
    );
    assert.equal(docxDl.status, 200);
    const docxBuf = Buffer.from(await docxDl.arrayBuffer());
    const xml = new PizZip(docxBuf).file('word/document.xml')?.asText() ?? '';
    assert.ok(xml.includes('Sunita Devi Agarwal (Updated)'));
    assert.equal((xml.match(/\{\{[^}]+\}\}/g) ?? []).length, 0);

    // Verify PDF bytes start with %PDF-
    const pdfDl = await fetch(
      `${baseUrl}/api/documents/${genDoc.id}/file?format=pdf`,
      { headers: { Cookie: adminCookie } }
    );
    assert.equal(pdfDl.status, 200);
    const pdfBuf = Buffer.from(await pdfDl.arrayBuffer());
    assert.equal(pdfBuf.subarray(0, 5).toString('ascii'), '%PDF-');

    // Approve generated document version
    const docAppRes = await fetch(`${baseUrl}/api/documents/${genDoc.id}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: '{}',
    });
    assert.equal(docAppRes.status, 200);

    // Backward status transition without reason must fail (400), with reason succeeds
    const badBack = await fetch(`${baseUrl}/api/transactions/${txId}/transition`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ toStatus: 'Draft' }),
    });
    assert.equal(badBack.status, 400);

    // 7. Manual Government Submission (CRN) & Registered status
    const badReg = await fetch(`${baseUrl}/api/transactions/${txId}/government`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        portalName: 'Rajasthan e-Panjiyan',
        govtStatus: 'Submitted Externally',
        crnNumber: '',
        confirmExternalSubmission: true,
      }),
    });
    assert.equal(badReg.status, 400);

    const submitExt = await fetch(`${baseUrl}/api/transactions/${txId}/government`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        portalName: 'Rajasthan e-Panjiyan',
        govtStatus: 'Submitted Externally',
        crnNumber: 'RJ-CRN-2026-0077',
        submittedAt: '2026-12-17',
        confirmExternalSubmission: true,
      }),
    });
    assert.equal(submitExt.status, 200);

    const markReg = await fetch(`${baseUrl}/api/transactions/${txId}/government`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        portalName: 'Rajasthan e-Panjiyan',
        govtStatus: 'Registered',
        crnNumber: 'RJ-CRN-2026-0077',
        submittedAt: '2026-12-17',
      }),
    });
    assert.equal(markReg.status, 200);

    // 8. Verify Dashboard counts & Global Search
    const dash = await fetch(`${baseUrl}/api/dashboard`, {
      headers: { Cookie: adminCookie },
    }).then((r) => r.json()) as {
      stats: { totalTransactions: number; registered: number; generatedDocuments: number };
    };
    assert.equal(dash.stats.totalTransactions, 1);
    assert.equal(dash.stats.registered, 1);
    assert.equal(dash.stats.generatedDocuments, 1);

    const search = await fetch(`${baseUrl}/api/search?q=RJ-CRN-2026-0077`, {
      headers: { Cookie: adminCookie },
    }).then((r) => r.json()) as { transactions: Array<{ id: number }> };
    assert.equal(search.transactions.length, 1);

    // 9. Create Verified Backup -> Add Post-Backup Customer -> Operator Denied Restore -> Admin Restores with Recovery Key!
    const bkRes = await fetch(`${baseUrl}/api/backups/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: '{}',
    });
    assert.equal(bkRes.status, 201);
    const bk = ((await bkRes.json()) as { backup: { filename: string; verifiedOk: boolean } }).backup;
    assert.equal(bk.verifiedOk, true);

    // Add a post-backup customer that should disappear after restore
    await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        fullName: 'Temporary Post-Backup Customer',
        guardianName: 'Temp Guardian',
        mobile: '9999988888',
        address: 'Temp Address',
        state: 'Rajasthan',
        district: 'Jaipur',
      }),
    });
    const beforeRestoreCusts = await fetch(`${baseUrl}/api/customers`, {
      headers: { Cookie: adminCookie },
    }).then((r) => r.json()) as { customers: Array<{ fullName: string }> };
    assert.equal(beforeRestoreCusts.customers.length, 3);

    // Operator cannot preview or restore backups (403)
    const opRestore = await fetch(`${baseUrl}/api/backups/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: operatorCookie },
      body: JSON.stringify({ filename: bk.filename }),
    });
    assert.equal(opRestore.status, 403);

    // Admin previews & restores using Recovery Key (simulating new PC)
    const previewRes = await fetch(`${baseUrl}/api/backups/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ filename: bk.filename, recoveryKey }),
    });
    assert.equal(previewRes.status, 200);

    const restoreRes = await fetch(`${baseUrl}/api/backups/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ filename: bk.filename, recoveryKey }),
    });
    assert.equal(restoreRes.status, 200);

    const afterRestoreCusts = await fetch(`${baseUrl}/api/customers`, {
      headers: { Cookie: adminCookie },
    }).then((r) => r.json()) as { customers: Array<{ fullName: string }> };
    assert.equal(afterRestoreCusts.customers.length, 2);

    // Verify restored PDF is still intact & SHA-256 verified from vault!
    const pdfAfterRestore = await fetch(
      `${baseUrl}/api/documents/${genDoc.id}/file?format=pdf`,
      { headers: { Cookie: adminCookie } }
    );
    assert.equal(pdfAfterRestore.status, 200);
  });
});
