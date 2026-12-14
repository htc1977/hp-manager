import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { parseConfigYaml, sessionSecretIsPlaceholder } from './load-config';

const examplePath = resolve(__dirname, '../../../../config/config.example.yaml');

test('die Beispielkonfiguration ist gültig', () => {
  const config = parseConfigYaml(readFileSync(examplePath, 'utf8'), examplePath);
  assert.equal(config.app.port, 3000);
  assert.equal(config.app.timezone, 'Europe/Berlin');
  assert.equal(config.app.publicUrl, null);
  assert.equal(config.database.database, 'onex');
  assert.equal(config.paths.documents, '/documents');
  assert.equal(config.auth.sessionTtlMinutes, 480);
  assert.equal(sessionSecretIsPlaceholder(config.auth.sessionSecret), true);
});

test('fehlende Session-Gültigkeit fällt auf 480 Minuten zurück', () => {
  const config = parseConfigYaml(minimalYaml({}), 'test');
  assert.equal(config.auth.sessionTtlMinutes, 480);
  assert.deepEqual(config.paths, {
    invoices: '/invoices',
    documents: '/documents',
    data: '/data',
  });
});

test('zu kurzer Schlüssel wird abgelehnt', () => {
  assert.throws(
    () => parseConfigYaml(minimalYaml({ encryptionKey: 'kurz' }), 'test'),
    /secrets.encryptionKey/,
  );
});

test('ungültige Zeitzone wird abgelehnt', () => {
  assert.throws(
    () => parseConfigYaml(minimalYaml({ timezone: 'Europa/Berlin' }), 'test'),
    /app.timezone/,
  );
});

test('öffentliche Adresse bleibt ohne Pfad', () => {
  const config = parseConfigYaml(minimalYaml({ publicUrl: 'https://praxis.example.test' }), 'test');
  assert.equal(config.app.publicUrl, 'https://praxis.example.test');
  assert.throws(
    () => parseConfigYaml(minimalYaml({ publicUrl: 'https://praxis.example.test/app' }), 'test'),
    /app.publicUrl/,
  );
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
  user: onex
  password: geheim
  database: onex
secrets:
  encryptionKey: ${overrides.encryptionKey ?? 'CHANGE_ME_ENCRYPTION_KEY'}
auth:
  sessionSecret: CHANGE_ME_SESSION_SECRET
  cookieSecure: false
`;
}
