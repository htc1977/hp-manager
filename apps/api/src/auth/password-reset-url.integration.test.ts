import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import { SMTPServer } from 'smtp-server';
import { createApplication } from '../create-application';
import { prepareDatabase } from '../prisma/prepare-database';
import { SESSION_COOKIE } from './session.middleware';

const password = 'korr3ktes-passwort';
const dbPassword = 'hp-local-dev';
const publicUrl = 'https://praxis.example.test';
const originals = {
  config: process.env.HP_CONFIG_PATH,
  web: process.env.HP_WEB_ROOT,
  tz: process.env.TZ,
};

let app: INestApplication;
let base: string;
let scratch: string;
let sink: { port: number; messages: string[]; close: () => Promise<void> };

before(async () => {
  provisionDatabase();
  scratch = mkdtempSync(join(tmpdir(), 'hp-reset-url-'));
  const configPath = join(scratch, 'config.yaml');
  writeFileSync(
    configPath,
    `app:
  port: 3000
  timezone: Europe/Berlin
  publicUrl: ${publicUrl}
database:
  host: 127.0.0.1
  port: 3306
  user: hp
  password: ${dbPassword}
  database: hp_reset_url_test
paths:
  invoices: ${join(scratch, 'invoices')}
  documents: ${join(scratch, 'documents')}
  data: ${join(scratch, 'data')}
secrets:
  encryptionKey: test-encryption-key
auth:
  sessionSecret: test-session-secret-value
  cookieSecure: false
  sessionTtlMinutes: 30
  users:
    - username: admin
      displayName: Verwaltung
      password: ${password}
      email: admin@praxis.test
`,
  );
  process.env.HP_CONFIG_PATH = configPath;
  delete process.env.HP_WEB_ROOT;
  await prepareDatabase();
  sink = await startSink();
  const running = await createApplication(false);
  app = running.app;
  await app.listen(0, '127.0.0.1');
  const address = app.getHttpServer().address();
  if (!address || typeof address === 'string') throw new Error('Testserver hat keinen Port');
  base = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await sink?.close().catch(() => undefined);
  await app?.close();
  restore('HP_CONFIG_PATH', originals.config);
  restore('HP_WEB_ROOT', originals.web);
  restore('TZ', originals.tz);
  if (scratch) rmSync(scratch, { recursive: true, force: true });
});

describe('Passwort-Reset-Link', { concurrency: 1 }, () => {
  it('nimmt die öffentliche Adresse trotz fremdem Origin', async () => {
    const login = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password }),
    });
    assert.equal(login.status, 200);
    const cookie = setCookies(login).find((line) => line.startsWith(`${SESSION_COOKIE}=`));
    assert.ok(cookie);
    const smtp = await fetch(`${base}/api/admin/smtp`, {
      method: 'PUT',
      headers: { cookie: cookie.split(';')[0] ?? '', 'content-type': 'application/json' },
      body: JSON.stringify({
        host: '127.0.0.1',
        port: sink.port,
        secure: false,
        user: 'mailer',
        password: 'mail-geheim',
        fromAddress: 'praxis@praxis.test',
        fromName: 'Praxis',
      }),
    });
    assert.equal(smtp.status, 200);

    sink.messages.length = 0;
    const requested = await fetch(`${base}/api/auth/password-reset`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://fremd.example',
        host: 'intern.example',
      },
      body: JSON.stringify({ email: 'admin@praxis.test' }),
    });
    assert.equal(requested.status, 200);
    assert.equal(sink.messages.length, 1);
    const raw = decoded(sink.messages[0] ?? '');
    assert.match(raw, /https:\/\/praxis\.example\.test\/passwort-zuruecksetzen\?token=/);
    assert.equal(raw.includes('fremd.example'), false);
    assert.equal(raw.includes('intern.example'), false);
  });
});

function provisionDatabase(): void {
  const sql = [
    "CREATE USER IF NOT EXISTS 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    "ALTER USER 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    'DROP DATABASE IF EXISTS hp_reset_url_test',
    'CREATE DATABASE hp_reset_url_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci',
    "GRANT ALL PRIVILEGES ON hp_reset_url_test.* TO 'hp'@'127.0.0.1'",
    'FLUSH PRIVILEGES',
  ].join('; ');
  execFileSync('sudo', ['mysql', '--socket=/var/run/mysqld/mysqld.sock', '-e', sql], {
    stdio: 'inherit',
  });
}

function startSink(): Promise<{ port: number; messages: string[]; close: () => Promise<void> }> {
  const messages: string[] = [];
  const server = new SMTPServer({
    authOptional: true,
    disabledCommands: ['STARTTLS'],
    onAuth(_auth, _session, callback) {
      callback(null, { user: 'mailer' });
    },
    onData(stream, _session, callback) {
      const chunks: Buffer[] = [];
      stream.on('data', (chunk: Buffer) => chunks.push(chunk));
      stream.on('end', () => {
        messages.push(Buffer.concat(chunks).toString('utf8'));
        callback();
      });
    },
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('SMTP ohne Port'));
        return;
      }
      resolve({
        port: address.port,
        messages,
        close: () =>
          new Promise((done) => {
            server.close(() => done());
          }),
      });
    });
  });
}

function setCookies(response: Response): string[] {
  return typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
}

function decoded(raw: string): string {
  return raw
    .replace(/=\r?\n/g, '')
    .replace(/=([0-9A-Fa-f]{2})/g, (_, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    );
}

function restore(name: 'HP_CONFIG_PATH' | 'HP_WEB_ROOT' | 'TZ', value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name];
    return;
  }
  process.env[name] = value;
}
