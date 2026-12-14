import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  hashPassword,
  passwordResetMail,
  RESET_TTL_MS,
  resetExpiresAt,
  resetTokenUsable,
  verifyPassword,
} from './password';

describe('Passwort', () => {
  it('prüft einen Hash und lehnt das alte Passwort ab', async () => {
    const stored = await hashPassword('richtig');
    assert.equal(stored.includes('richtig'), false);
    assert.equal(await verifyPassword('richtig', stored), true);
    assert.equal(await verifyPassword('falsch', stored), false);
  });

  it('begrenzt den Reset-Token auf 15 Minuten', () => {
    const sent = new Date('2026-12-14T12:00:00.000Z');
    const expires = resetExpiresAt(sent);
    assert.equal(expires.getTime() - sent.getTime(), RESET_TTL_MS);
    assert.equal(RESET_TTL_MS, 15 * 60 * 1000);
    assert.equal(resetTokenUsable({ usedAt: null, expiresAt: expires }, sent), true);
    assert.equal(
      resetTokenUsable({ usedAt: null, expiresAt: expires }, new Date(expires.getTime())),
      false,
    );
    assert.equal(
      resetTokenUsable({ usedAt: sent, expiresAt: expires }, new Date(sent.getTime() + 1000)),
      false,
    );
  });

  it('nennt die Gültigkeit in der Mail und legt den Link offen, nicht einen gespeicherten Hash', () => {
    const mail = passwordResetMail('https://praxis.test/passwort-zuruecksetzen?token=abc');
    assert.match(mail.text, /15 Minuten/);
    assert.match(mail.text, /token=abc/);
    assert.equal(mail.text.includes('scrypt'), false);
  });
});
