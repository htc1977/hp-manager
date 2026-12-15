import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  PORTAL_OTP_ATTEMPTS,
  PORTAL_OTP_TTL_MS,
  checkPortalCode,
  hashPortalCode,
  portalCodeExpiresAt,
  type StoredPortalCode,
} from './portal-otp';

function stored(overrides: Partial<StoredPortalCode> = {}): StoredPortalCode {
  const created = new Date('2026-12-15T10:00:00.000Z');
  return {
    codeHash: hashPortalCode('123456'),
    expiresAt: portalCodeExpiresAt(created),
    attempts: 0,
    usedAt: null,
    ...overrides,
  };
}

describe('Portal-Einmalcode', () => {
  const now = new Date('2026-12-15T10:05:00.000Z');

  it('gilt zehn Minuten und akzeptiert nur den richtigen Code', () => {
    const created = new Date('2026-12-15T10:00:00.000Z');
    assert.equal(portalCodeExpiresAt(created).getTime() - created.getTime(), PORTAL_OTP_TTL_MS);
    assert.equal(checkPortalCode(stored(), '123456', now).ok, true);
    const wrong = checkPortalCode(stored(), '000000', now);
    assert.equal(wrong.ok, false);
    if (!wrong.ok) assert.equal(wrong.countAttempt, true);
  });

  it('lehnt abgelaufene, verbrauchte und gesperrte Codes ab', () => {
    const expired = checkPortalCode(
      stored({ expiresAt: new Date('2026-12-15T10:04:00.000Z') }),
      '123456',
      now,
    );
    assert.deepEqual(expired, { ok: false, countAttempt: false });
    const used = checkPortalCode(stored({ usedAt: now }), '123456', now);
    assert.deepEqual(used, { ok: false, countAttempt: false });
    const locked = checkPortalCode(stored({ attempts: PORTAL_OTP_ATTEMPTS }), '123456', now);
    assert.deepEqual(locked, { ok: false, countAttempt: false });
    assert.equal(checkPortalCode(null, '123456', now).ok, false);
  });
});
