import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NAVIGATION_ITEMS } from '../../shared/constants/app';
import { GOVT_STATUSES, INTERNAL_STATUSES } from '../../shared/constants/status';
import { PingRequestSchema } from '../../shared/schemas/ipc';

describe('IPC schemas and domain constants', () => {
  it('validates ping payloads strictly', () => {
    assert.equal(PingRequestSchema.safeParse({}).success, true);
    assert.equal(
      PingRequestSchema.safeParse({ clientTimeIso: '2026-12-17T09:30:00.000Z' }).success,
      true
    );
    assert.equal(
      PingRequestSchema.safeParse({ clientTimeIso: 'not-a-date' }).success,
      false
    );
  });

  it('includes Reports and Legacy Import in navigation', () => {
    const reports = NAVIGATION_ITEMS.find((item) => item.id === 'reports');
    const legacyImport = NAVIGATION_ITEMS.find((item) => item.id === 'import');
    assert.equal(reports?.demoEnabled, true);
    assert.equal(legacyImport?.demoEnabled, true);
  });

  it('keeps Internal and Government statuses completely separate', () => {
    assert.ok(INTERNAL_STATUSES.includes('Approved'));
    assert.ok(GOVT_STATUSES.includes('Registered'));
    assert.ok(!INTERNAL_STATUSES.includes('Registered' as never));
    assert.ok(!GOVT_STATUSES.includes('Approved' as never));
  });
});
