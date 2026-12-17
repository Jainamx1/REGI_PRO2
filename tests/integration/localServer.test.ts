import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { createPropertyDeskApp, ServerBundle } from '../../server/index';

describe('Local Node server security and endpoints', () => {
  let tempDir = '';
  let bundle: ServerBundle;
  let baseUrl = '';

  before(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'propertydesk-srv-'));
    bundle = createPropertyDeskApp({
      dataDir: tempDir,
      allowTestKeyFallback: true,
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

  it('returns app info with demo mode and security headers', async () => {
    const res = await fetch(`${baseUrl}/api/app/info`);
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('content-security-policy')?.includes("default-src 'self'"));
    assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
    const body = (await res.json()) as { appName: string; mode: string };
    assert.equal(body.appName, 'PropertyDesk');
    assert.equal(body.mode, 'demo');
  });

  it('validates POST /api/app/ping with Zod and rejects invalid input', async () => {
    const okRes = await fetch(`${baseUrl}/api/app/ping`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientTimeIso: '2026-12-17T09:30:00.000Z' }),
    });
    assert.equal(okRes.status, 200);
    const okBody = (await okRes.json()) as { ok: boolean };
    assert.equal(okBody.ok, true);

    const badRes = await fetch(`${baseUrl}/api/app/ping`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientTimeIso: 'not-a-timestamp' }),
    });
    assert.equal(badRes.status, 400);
  });

  it('blocks cross-origin POST requests', async () => {
    const res = await fetch(`${baseUrl}/api/app/ping`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil.example',
      },
      body: JSON.stringify({}),
    });
    assert.equal(res.status, 403);
  });

  it('serves built HTML shell from dist/', async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.ok(html.includes('PropertyDesk'));
    assert.ok(html.includes('./assets/app.js'));
  });
});
