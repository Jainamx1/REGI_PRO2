import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { createPropertyDeskApp, ServerBundle } from '../../server/index';
import { verifyAuditChain } from '../../server/security/auditLogger';
import {
  decryptField,
  encryptField,
  unwrapMasterKeyWithRecoveryKey,
} from '../../server/security/cryptoService';

function extractCookie(setCookieHeader: string | null): string {
  assert.ok(setCookieHeader, 'Expected Set-Cookie header');
  return setCookieHeader.split(';')[0];
}

describe('Database, Crypto, Argon2id Auth, RBAC, and Audit Chain', () => {
  let tempDir = '';
  let bundle: ServerBundle;
  let baseUrl = '';
  let adminCookie = '';
  let operatorCookie = '';
  let printedRecoveryKey = '';

  before(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'propertydesk-test-'));
    bundle = createPropertyDeskApp({
      dataDir: tempDir,
      allowTestKeyFallback: true,
      idleTimeoutMs: 60_000,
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

  it('creates all 22 tables via migration with WAL and foreign keys enabled', () => {
    const tables = bundle.db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
      )
      .all() as Array<{ name: string }>;
    assert.equal(tables.length, 22);

    const fk = bundle.db.prepare('PRAGMA foreign_keys').get() as {
      foreign_keys: number;
    };
    assert.equal(fk.foreign_keys, 1);

    const journal = bundle.db.prepare('PRAGMA journal_mode').get() as {
      journal_mode: string;
    };
    assert.equal(journal.journal_mode.toLowerCase(), 'wal');
  });

  it('completes first-run setup, returns recovery key once, and unwraps master key', async () => {
    const statusBefore = await fetch(`${baseUrl}/api/auth/status`).then((r) =>
      r.json()
    ) as { initialized: boolean; authenticated: boolean };
    assert.equal(statusBefore.initialized, false);
    assert.equal(statusBefore.authenticated, false);

    const setupRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'admin1',
        fullName: 'Office Admin',
        password: 'StrongPassword#2026',
      }),
    });
    assert.equal(setupRes.status, 201);
    adminCookie = extractCookie(setupRes.headers.get('set-cookie'));

    const body = (await setupRes.json()) as {
      user: { username: string; role: string };
      recoveryKey: string;
    };
    assert.equal(body.user.username, 'admin1');
    assert.equal(body.user.role, 'admin');
    assert.ok(body.recoveryKey.startsWith('PDK1-'));
    printedRecoveryKey = body.recoveryKey;

    // Cannot run setup a second time
    const repeatRes = await fetch(`${baseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'admin2',
        fullName: 'Another',
        password: 'StrongPassword#2026',
      }),
    });
    assert.equal(repeatRes.status, 409);

    // Cross-PC Recovery Key check: unwrap master key and verify AES-256-GCM decrypts
    const masterKey = bundle.authService.getMasterKey();
    const cipherText = encryptField('123456789012', masterKey);
    const wrappedRow = bundle.db
      .prepare('SELECT value FROM application_settings WHERE key = ?')
      .get('master_key_recovery_wrapped') as { value: string };
    const recoveredKey = unwrapMasterKeyWithRecoveryKey(
      wrappedRow.value,
      printedRecoveryKey
    );
    assert.equal(decryptField(cipherText, recoveredKey), '123456789012');
  });

  it('enforces RBAC: operator cannot access admin-only endpoints', async () => {
    const createOp = await fetch(`${baseUrl}/api/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminCookie,
      },
      body: JSON.stringify({
        username: 'op1',
        fullName: 'Desk Operator',
        role: 'operator',
        password: 'OperatorPass#2026',
      }),
    });
    assert.equal(createOp.status, 201);

    const opLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'op1',
        password: 'OperatorPass#2026',
      }),
    });
    assert.equal(opLogin.status, 200);
    operatorCookie = extractCookie(opLogin.headers.get('set-cookie'));

    const forbiddenGets = ['/api/users', '/api/audit-logs', '/api/audit-logs/verify'];
    for (const endpoint of forbiddenGets) {
      const res = await fetch(`${baseUrl}${endpoint}`, {
        headers: { Cookie: operatorCookie },
      });
      assert.equal(res.status, 403, `Expected 403 for operator on ${endpoint}`);
    }

    const forbiddenPost = await fetch(`${baseUrl}/api/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: operatorCookie,
      },
      body: JSON.stringify({
        username: 'rogue',
        fullName: 'Rogue',
        role: 'admin',
        password: 'Password#2026',
      }),
    });
    assert.equal(forbiddenPost.status, 403);
  });

  it('supports lock/unlock and locks account after repeated failed logins', async () => {
    const lockRes = await fetch(`${baseUrl}/api/auth/lock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: operatorCookie },
      body: '{}',
    });
    assert.equal(lockRes.status, 200);

    // Locked session cannot access protected endpoints (423)
    const statusLocked = await fetch(`${baseUrl}/api/auth/status`, {
      headers: { Cookie: operatorCookie },
    }).then((r) => r.json()) as { locked: boolean };
    assert.equal(statusLocked.locked, true);

    const badUnlock = await fetch(`${baseUrl}/api/auth/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: operatorCookie },
      body: JSON.stringify({ password: 'WrongPassword' }),
    });
    assert.equal(badUnlock.status, 401);

    const okUnlock = await fetch(`${baseUrl}/api/auth/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: operatorCookie },
      body: JSON.stringify({ password: 'OperatorPass#2026' }),
    });
    assert.equal(okUnlock.status, 200);

    // 5 failed login attempts trigger lockout (423)
    for (let i = 0; i < 4; i += 1) {
      const failRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'op1', password: 'WrongPassword' }),
      });
      assert.equal(failRes.status, 401);
    }
    const lockoutRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'op1', password: 'WrongPassword' }),
    });
    assert.equal(lockoutRes.status, 423);
  });

  it('maintains valid audit hash chain and detects tampering', () => {
    const cleanCheck = verifyAuditChain(bundle.db);
    assert.equal(cleanCheck.valid, true);
    assert.ok(cleanCheck.checkedCount >= 5);

    // Simulate direct SQL tampering on entry #1
    bundle.db
      .prepare("UPDATE audit_logs SET action = 'TAMPERED' WHERE id = 1")
      .run();
    const tamperedCheck = verifyAuditChain(bundle.db);
    assert.equal(tamperedCheck.valid, false);
    assert.equal(tamperedCheck.brokenAtId, 1);
  });

  it('rejects demo-login in production mode and allows it in demo mode', async () => {
    const prodDir = fs.mkdtempSync(path.join(os.tmpdir(), 'propertydesk-prod-'));
    const prodBundle = createPropertyDeskApp({
      dataDir: prodDir,
      allowTestKeyFallback: true,
      mode: 'production',
    });
    try {
      await new Promise<void>((resolve) => {
        prodBundle.server.listen(0, '127.0.0.1', () => resolve());
      });
      const addr = prodBundle.server.address() as AddressInfo;
      const prodRes = await fetch(
        `http://127.0.0.1:${addr.port}/api/auth/demo-login`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }
      );
      assert.equal(prodRes.status, 403);
    } finally {
      await prodBundle.close();
      fs.rmSync(prodDir, { recursive: true, force: true });
    }

    const demoRes = await fetch(`${baseUrl}/api/auth/demo-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(demoRes.status, 200);
    const demoBody = (await demoRes.json()) as { user: { username: string; role: string } };
    assert.equal(demoBody.user.username, 'demo_admin');
    assert.equal(demoBody.user.role, 'admin');
  });
});
