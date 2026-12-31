import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { importableAccounts, mailPageBase, resetPageBase, usernameError } from './user-rules';

describe('Benutzerregeln', () => {
  it('übernimmt kein CHANGE_ME-Passwort', () => {
    const accounts = importableAccounts([
      {
        username: 'admin',
        displayName: 'Verwaltung',
        password: 'CHANGE_ME',
        email: 'a@praxis.test',
      },
      {
        username: 'praxis',
        displayName: 'Praxis',
        password: 'ein-langes-passwort',
        email: 'praxis@praxis.test',
      },
    ]);
    assert.deepEqual(
      accounts.map((account) => account.username),
      ['praxis'],
    );
    assert.equal(accounts[0]?.email, 'praxis@praxis.test');
  });

  it('lehnt Leerzeichen im Benutzernamen ab', () => {
    assert.ok(usernameError('mit leerzeichen'));
  });

  it('baut die Basis des Reset-Links aus dem Origin', () => {
    assert.equal(resetPageBase({ origin: 'https://praxis.test' }), 'https://praxis.test');
    assert.equal(
      resetPageBase({ origin: 'javascript:alert(1)', protocol: 'https', host: 'praxis.test' }),
      'https://praxis.test',
    );
  });

  it('nimmt die öffentliche Adresse vor Origin und Host', () => {
    assert.equal(
      mailPageBase({
        publicUrl: 'https://praxis.example.test',
        origin: 'https://fremd.example',
        protocol: 'https',
        host: 'intern.example',
      }),
      'https://praxis.example.test',
    );
    assert.equal(
      mailPageBase({ origin: 'https://praxis.test', protocol: 'http', host: 'intern.example' }),
      'https://praxis.test',
    );
  });
});
