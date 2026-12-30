import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AppConfig } from '@hp/shared';
import { HealthController } from './health.controller';

test('Health nennt Dienst und Zeitzone und fragt keine Datenbank', () => {
  const controller = new HealthController(config());
  assert.deepEqual(controller.health(), {
    status: 'ok',
    service: 'hp',
    timezone: 'Europe/Berlin',
  });
});

function config(): AppConfig {
  return {
    app: { port: 3000, timezone: 'Europe/Berlin', publicUrl: null },
    database: { host: 'db', port: 3306, user: 'hp', password: 'geheim', database: 'hp' },
    paths: { invoices: '/invoices', documents: '/documents', data: '/data' },
    editor: { sitzungen: [], therapieplaene: [], rechnungen: [], vorlagen: [] },
    secrets: { encryptionKey: 'CHANGE_ME_ENCRYPTION_KEY' },
    auth: {
      sessionSecret: 'CHANGE_ME_SESSION_SECRET',
      cookieSecure: false,
      sessionTtlMinutes: 480,
      users: [],
    },
  };
}
