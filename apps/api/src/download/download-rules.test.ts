import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkDownloadCode, codeOnCooldown, hashSecret, type StoredCode } from './download-rules';

function stored(overrides: Partial<StoredCode> = {}): StoredCode {
  const now = new Date('2026-12-15T10:00:00.000Z');
  return {
    codeHash: hashSecret('123456'),
    expiresAt: new Date(now.getTime() + 15 * 60 * 1000),
    attempts: 0,
    consumedAt: null,
    createdAt: now,
    ...overrides,
  };
}

describe('Download-Code', () => {
  const now = new Date('2026-12-15T10:00:30.000Z');

  it('akzeptiert den richtigen Code und sperrt nach fünf Fehlversuchen', () => {
    assert.equal(checkDownloadCode(stored(), '123456', now).ok, true);
    assert.equal(checkDownloadCode(stored(), '000000', now).ok, false);
    const locked = checkDownloadCode(stored({ attempts: 4 }), '000000', now);
    assert.equal(locked.ok, false);
    if (!locked.ok) assert.equal(locked.reason, 'locked');
  });

  it('ersetzt einen frischen Code nicht', () => {
    assert.equal(codeOnCooldown(stored(), now), true);
    assert.equal(
      codeOnCooldown(stored({ createdAt: new Date('2026-12-15T09:58:00.000Z') }), now),
      false,
    );
  });
});
