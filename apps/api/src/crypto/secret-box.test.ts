import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decryptSecret, encryptSecret, encryptionKeyError } from './secret-box';

describe('Secret-Box', () => {
  it('verschlüsselt und liest ein SMTP-Passwort', () => {
    const key = 'test-encryption-key';
    const stored = encryptSecret('smtp-geheim', key);
    assert.equal(stored.includes('smtp-geheim'), false);
    assert.equal(decryptSecret(stored, key), 'smtp-geheim');
  });

  it('verweigert den Platzhalter', () => {
    assert.match(encryptionKeyError('CHANGE_ME_ENCRYPTION_KEY') ?? '', /Platzhalter/);
  });
});
