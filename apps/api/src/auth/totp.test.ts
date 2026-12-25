import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { generateTotpSecret, totpAuthUrl, totpCode, verifyTotp } from './totp';

describe('TOTP', () => {
  it('trifft den RFC-6238-Vektor für SHA1 und sechs Stellen', () => {
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    assert.equal(totpCode(secret, 59_000), '287082');
    assert.equal(verifyTotp(secret, '287082', 59_000), true);
    assert.equal(verifyTotp(secret, '000000', 59_000), false);
  });

  it('erzeugt ein Geheimnis und eine otpauth-URL', () => {
    const secret = generateTotpSecret();
    assert.match(secret, /^[A-Z2-7]+$/);
    const url = totpAuthUrl({ secret, username: 'admin', issuer: 'Praxisverwaltung' });
    assert.match(url, /^otpauth:\/\/totp\//);
    assert.equal(url.includes(secret), true);
    assert.equal(verifyTotp(secret, totpCode(secret)), true);
  });
});
