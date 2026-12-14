import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseConfigYaml } from './load-config';

const sample = `
app:
  port: 3000
  timezone: Europe/Berlin
database:
  host: db.internal
  port: 3306
  user: hp
  password: geheim
  database: hp_manager
secrets:
  encryptionKey: test-encryption-key
auth:
  sessionSecret: test-session-secret-value
  cookieSecure: false
  users:
    - username: admin
      displayName: Verwaltung
      password: CHANGE_ME
      email: admin@praxis.test
`;

describe('Konfiguration', () => {
  it('liest Anmeldung, Datenbank und Pfade', () => {
    const config = parseConfigYaml(sample, 'test');
    assert.equal(config.app.timezone, 'Europe/Berlin');
    assert.equal(config.auth.sessionTtlMinutes, 480);
    assert.equal(config.auth.users[0]?.email, 'admin@praxis.test');
    assert.equal(config.paths.documents, '/documents');
    assert.equal(config.database.password, 'geheim');
  });

  it('lehnt ein kurzes Session-Geheimnis ab', () => {
    assert.throws(
      () => parseConfigYaml(sample.replace('test-session-secret-value', 'kurz'), 'test'),
      /sessionSecret/,
    );
  });
});
