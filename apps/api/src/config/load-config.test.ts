import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';
import { parseConfigYaml, sessionSecretIsPlaceholder } from './load-config';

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

  const invoice = ['listen', 'fett', 'kursiv'];

  it('erlaubt ohne Editor-Abschnitt alle Standardformate', () => {
    const all = ['ueberschriften', 'listen', 'fett', 'kursiv', 'links'];
    const expected = { sitzungen: all, therapieplaene: all, rechnungen: invoice, vorlagen: all };
    assert.deepEqual(parseConfigYaml(sample, 'test').editor, expected);
    assert.deepEqual(parseConfigYaml(`${sample}editor:\n`, 'test').editor, expected);
    assert.deepEqual(parseConfigYaml(`${sample}editor:\n  sitzungen:\n`, 'test').editor, expected);
    const examplePath = resolve(__dirname, '../../../../config/config.example.yaml');
    const example = readFileSync(examplePath, 'utf8');
    assert.match(example, /^editor:/m);
    assert.deepEqual(parseConfigYaml(example, examplePath).editor, expected);
  });

  it('liest die Editor-Formate je Bereich getrennt', () => {
    const config = parseConfigYaml(
      `${sample}editor:\n  sitzungen: [kursiv, fett, fett]\n  therapieplaene: []\n`,
      'test',
    );
    assert.deepEqual(config.editor, {
      sitzungen: ['fett', 'kursiv'],
      therapieplaene: [],
      rechnungen: invoice,
      vorlagen: ['ueberschriften', 'listen', 'fett', 'kursiv', 'links'],
    });
    const own = parseConfigYaml(`${sample}editor:\n  rechnungen: [fett]\n`, 'test');
    assert.deepEqual(own.editor.rechnungen, ['fett']);
    assert.equal(own.editor.sitzungen.length, 5);
    const templates = parseConfigYaml(`${sample}editor:\n  vorlagen: [listen, fett]\n`, 'test');
    assert.deepEqual(templates.editor.vorlagen, ['listen', 'fett']);
    assert.equal(templates.editor.sitzungen.length, 5);
    const partial = parseConfigYaml(`${sample}editor:\n  therapieplaene: [listen]\n`, 'test');
    assert.equal(partial.editor.sitzungen.length, 5);
    assert.deepEqual(partial.editor.therapieplaene, ['listen']);
  });

  it('lehnt unbekannte Editor-Formate und -Bereiche ab', () => {
    const parse = (yaml: string) => () => parseConfigYaml(`${sample}${yaml}`, 'test');
    assert.throws(parse('editor:\n  sitzungen: [tabellen]\n'), /editor.sitzungen 'tabellen'/);
    assert.throws(parse('editor:\n  therapieplaene: fett\n'), /editor.therapieplaene/);
    assert.throws(parse('editor:\n  sitzung: [fett]\n'), /editor.sitzung/);
    assert.throws(parse('editor:\n  vorlagen: [code]\n'), /editor.vorlagen 'code'/);
    assert.throws(parse('editor: fett\n'), /editor muss ein Objekt sein/);
  });

  it('lehnt ein kurzes Session-Geheimnis ab', () => {
    assert.throws(
      () => parseConfigYaml(sample.replace('test-session-secret-value', 'kurz'), 'test'),
      /sessionSecret/,
    );
  });

  it('liest die Beispielkonfiguration', () => {
    const examplePath = resolve(__dirname, '../../../../config/config.example.yaml');
    const config = parseConfigYaml(readFileSync(examplePath, 'utf8'), examplePath);
    assert.equal(config.app.port, 3000);
    assert.equal(config.app.timezone, 'Europe/Berlin');
    assert.equal(config.app.publicUrl, null);
    assert.equal(config.database.database, 'hp');
    assert.equal(config.paths.documents, '/documents');
    assert.equal(config.auth.sessionTtlMinutes, 480);
    assert.equal(sessionSecretIsPlaceholder(config.auth.sessionSecret), true);
  });

  it('fällt ohne Session-Gültigkeit auf 480 Minuten zurück', () => {
    const config = parseConfigYaml(minimalYaml({}), 'test');
    assert.equal(config.auth.sessionTtlMinutes, 480);
    assert.deepEqual(config.paths, {
      invoices: '/invoices',
      documents: '/documents',
      data: '/data',
    });
    assert.deepEqual(config.auth.users, []);
  });

  it('lehnt einen zu kurzen Schlüssel ab', () => {
    assert.throws(
      () => parseConfigYaml(minimalYaml({ encryptionKey: 'kurz' }), 'test'),
      /secrets.encryptionKey/,
    );
  });

  it('lehnt eine ungültige Zeitzone ab', () => {
    assert.throws(
      () => parseConfigYaml(minimalYaml({ timezone: 'Europa/Berlin' }), 'test'),
      /app.timezone/,
    );
  });

  it('lässt die öffentliche Adresse nur ohne Pfad zu', () => {
    const config = parseConfigYaml(
      minimalYaml({ publicUrl: 'https://praxis.example.test' }),
      'test',
    );
    assert.equal(config.app.publicUrl, 'https://praxis.example.test');
    assert.throws(
      () => parseConfigYaml(minimalYaml({ publicUrl: 'https://praxis.example.test/app' }), 'test'),
      /app.publicUrl/,
    );
  });
});

function minimalYaml(overrides: {
  encryptionKey?: string;
  timezone?: string;
  publicUrl?: string;
}): string {
  const publicUrl = overrides.publicUrl ? `\n  publicUrl: ${overrides.publicUrl}` : '';
  return `
app:
  port: 3000
  timezone: ${overrides.timezone ?? 'Europe/Berlin'}${publicUrl}
database:
  host: db
  port: 3306
  user: hp
  password: geheim
  database: hp
secrets:
  encryptionKey: ${overrides.encryptionKey ?? 'CHANGE_ME_ENCRYPTION_KEY'}
auth:
  sessionSecret: CHANGE_ME_SESSION_SECRET
  cookieSecure: false
`;
}
