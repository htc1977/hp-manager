import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { PrismaClient } from '@prisma/client';
import { SMTPServer } from 'smtp-server';
import type { INestApplication } from '@nestjs/common';
import { PASSWORD_RESET_NOTICE } from '@hp/shared';
import { createApplication } from '../create-application';
import { loadConfig } from '../config/load-config';
import { prepareDatabase } from '../prisma/prepare-database';
import { databaseUrl } from '../prisma/database-url';
import { hashResetToken } from './password';
import { SESSION_COOKIE } from './session.middleware';

const password = 'korr3ktes-passwort';
const dbPassword = 'hp-local-dev';
const originals = {
  config: process.env.HP_CONFIG_PATH,
  web: process.env.HP_WEB_ROOT,
  tz: process.env.TZ,
};

let app: INestApplication;
let base: string;
let scratch: string;
let prisma: PrismaClient;
let sink: { port: number; messages: string[]; close: () => Promise<void> };

before(async () => {
  provisionDatabase();
  scratch = mkdtempSync(join(tmpdir(), 'hp-auth-staff-'));
  const configPath = join(scratch, 'config.yaml');
  writeFileSync(
    configPath,
    `app:
  port: 3000
  timezone: Europe/Berlin
database:
  host: 127.0.0.1
  port: 3306
  user: hp
  password: ${dbPassword}
  database: hp_auth_test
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
  prisma = new PrismaClient({ datasourceUrl: databaseUrl(loadConfig().database) });
});

after(async () => {
  await prisma?.$disconnect().catch(() => undefined);
  await sink?.close().catch(() => undefined);
  await app?.close();
  restore('HP_CONFIG_PATH', originals.config);
  restore('HP_WEB_ROOT', originals.web);
  restore('TZ', originals.tz);
  if (scratch) rmSync(scratch, { recursive: true, force: true });
});

describe('Staff-Anmeldung', { concurrency: 1 }, () => {
  it('meldet gültige Daten an und lehnt falsche ohne Cookie ab', async () => {
    const denied = await post('/api/auth/login', { username: 'admin', password: 'falsch' });
    assert.equal(denied.status, 401);
    assert.equal(await denied.text().then((body) => body.includes('falsch')), false);
    assert.equal(sessionCookie(denied), undefined);

    const login = await post('/api/auth/login', { username: 'admin', password });
    assert.equal(login.status, 200);
    const user = (await login.json()) as { username: string; role: string };
    assert.equal(user.username, 'admin');
    assert.equal(user.role, 'administrator');
    const raw = JSON.stringify(user);
    assert.equal(raw.includes(password), false);
    assert.equal(raw.includes('scrypt'), false);
    const cookie = sessionCookie(login);
    assert.ok(cookie);
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /Path=\/api/i);
    assert.match(cookie, /SameSite=Lax/i);

    const me = await fetch(`${base}/api/auth/me`, { headers: { cookie: pair(cookie) } });
    assert.equal(me.status, 200);
  });

  it('legt den Versand-Debugmodus per Schalter sofort ab', async () => {
    const cookie = await adminCookie();
    const saved = await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: true });
    assert.equal(saved.status, 200);
    assert.deepEqual(await saved.json(), { enabled: true });
    const read = await fetch(`${base}/api/admin/mail-debug`, { headers: { cookie: pair(cookie) } });
    assert.deepEqual(await read.json(), { enabled: true });
    const off = await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: false });
    assert.deepEqual(await off.json(), { enabled: false });
  });

  it('setzt per Reset ein neues Passwort und entwertet das alte', async () => {
    const cookie = await adminCookie();
    const smtp = await send('/api/admin/smtp', cookie, 'PUT', {
      host: '127.0.0.1',
      port: sink.port,
      secure: false,
      user: 'mailer',
      password: 'mail-geheim',
      fromAddress: 'praxis@praxis.test',
      fromName: 'Praxis',
    });
    assert.equal(smtp.status, 200);
    const smtpBody = JSON.stringify(await smtp.json());
    assert.equal(smtpBody.includes('mail-geheim'), false);
    assert.equal(smtpBody.includes('passwordCipher'), false);

    const secure = await send('/api/admin/smtp/secure', cookie, 'PATCH', { secure: true });
    assert.equal(secure.status, 200);
    assert.equal(((await secure.json()) as { secure: boolean }).secure, true);
    await send('/api/admin/smtp/secure', cookie, 'PATCH', { secure: false });

    sink.messages.length = 0;
    const requested = await post(
      '/api/auth/password-reset',
      { email: 'admin@praxis.test' },
      { origin: base },
    );
    assert.equal(requested.status, 200);
    const notice = (await requested.json()) as { message: string };
    assert.equal(notice.message, PASSWORD_RESET_NOTICE);
    assert.equal(JSON.stringify(notice).includes('token'), false);
    assert.equal(sink.messages.length, 1);
    const token = tokenFrom(sink.messages[0] ?? '');
    assert.ok(token);

    await prisma.passwordResetToken.updateMany({
      where: { tokenHash: hashResetToken(token) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const expired = await post('/api/auth/password-reset/confirm', {
      token,
      password: 'neues-passwort-1',
      passwordRepeat: 'neues-passwort-1',
    });
    assert.equal(expired.status, 422);

    sink.messages.length = 0;
    await post('/api/auth/password-reset', { email: 'admin@praxis.test' }, { origin: base });
    const fresh = tokenFrom(sink.messages[0] ?? '');
    const nextPassword = 'neues-passwort-2';
    const confirmed = await post('/api/auth/password-reset/confirm', {
      token: fresh,
      password: nextPassword,
      passwordRepeat: nextPassword,
    });
    assert.equal(confirmed.status, 204);

    const again = await post('/api/auth/password-reset/confirm', {
      token: fresh,
      password: 'noch-ein-passwort',
      passwordRepeat: 'noch-ein-passwort',
    });
    assert.equal(again.status, 422);

    const oldLogin = await post('/api/auth/login', { username: 'admin', password });
    assert.equal(oldLogin.status, 401);
    const newLogin = await post('/api/auth/login', { username: 'admin', password: nextPassword });
    assert.equal(newLogin.status, 200);
    await post(
      '/api/auth/password',
      { currentPassword: nextPassword, password, passwordRepeat: password },
      pair(sessionCookie(newLogin) ?? ''),
    );
  });

  it('beendet beim eigenen Passwortwechsel die anderen Sitzungen', async () => {
    const first = await post('/api/auth/login', { username: 'admin', password });
    const second = await post('/api/auth/login', { username: 'admin', password });
    const firstCookie = sessionCookie(first);
    const secondCookie = sessionCookie(second);
    assert.ok(firstCookie && secondCookie);
    const changed = await post(
      '/api/auth/password',
      {
        currentPassword: password,
        password: 'zwischen-passwort',
        passwordRepeat: 'zwischen-passwort',
      },
      pair(firstCookie),
    );
    assert.equal(changed.status, 204);
    const current = await fetch(`${base}/api/auth/me`, { headers: { cookie: pair(firstCookie) } });
    assert.equal(current.status, 200);
    const other = await fetch(`${base}/api/auth/me`, { headers: { cookie: pair(secondCookie) } });
    assert.equal(other.status, 401);
    const old = await post('/api/auth/login', { username: 'admin', password });
    assert.equal(old.status, 401);
    const restored = await post('/api/auth/login', {
      username: 'admin',
      password: 'zwischen-passwort',
    });
    assert.equal(restored.status, 200);
    await post(
      '/api/auth/password',
      {
        currentPassword: 'zwischen-passwort',
        password,
        passwordRepeat: password,
      },
      pair(sessionCookie(restored) ?? ''),
    );
  });

  it('verweigert das Löschen des letzten Administrators', async () => {
    const cookie = await adminCookie();
    const roles = (await (
      await fetch(`${base}/api/roles`, { headers: { cookie: pair(cookie) } })
    ).json()) as {
      id: number;
      key: string;
    }[];
    const adminRole = roles.find((role) => role.key === 'administrator');
    const assistant = roles.find((role) => role.key === 'assistent');
    assert.ok(adminRole && assistant);
    const me = (await (
      await fetch(`${base}/api/auth/me`, { headers: { cookie: pair(cookie) } })
    ).json()) as {
      id: number;
    };

    const created = await send('/api/users', cookie, 'POST', {
      username: 'zweite',
      displayName: 'Zweite Verwaltung',
      email: 'zweite@praxis.test',
      password: 'zweites-passwort',
      passwordRepeat: 'zweites-passwort',
      roleId: adminRole.id,
    });
    assert.equal(created.status, 201);
    const second = (await created.json()) as { id: number };
    const listed = JSON.stringify(
      await (await fetch(`${base}/api/users`, { headers: { cookie: pair(cookie) } })).json(),
    );
    assert.equal(listed.includes('zweites-passwort'), false);
    assert.equal(listed.includes('passwordHash'), false);

    const removed = await send(`/api/users/${second.id}`, cookie, 'DELETE');
    assert.equal(removed.status, 204);

    const last = await send(`/api/users/${me.id}`, cookie, 'DELETE');
    assert.equal(last.status, 422);
    assert.match(await last.text(), /letzte Administrator/);

    const demoted = await send(`/api/users/${me.id}`, cookie, 'PATCH', {
      displayName: 'Verwaltung',
      email: 'admin@praxis.test',
      roleId: assistant.id,
    });
    assert.equal(demoted.status, 422);
    assert.match(await demoted.text(), /letzte Administrator/);

    const still = await fetch(`${base}/api/auth/me`, { headers: { cookie: pair(cookie) } });
    assert.equal(((await still.json()) as { role: string }).role, 'administrator');
  });

  it('sperrt die Anmeldung nach fünf falschen Passwörtern', async () => {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const denied = await post('/api/auth/login', { username: 'admin', password: 'falsch' });
      assert.equal(denied.status, 401);
    }
    const locked = await post('/api/auth/login', { username: 'admin', password: 'falsch' });
    assert.equal(locked.status, 429);
    assert.match(await locked.text(), /Zu viele Fehlversuche/);
    const evenCorrect = await post('/api/auth/login', { username: 'admin', password });
    assert.equal(evenCorrect.status, 429);
    assert.equal(sessionCookie(evenCorrect), undefined);
  });
});

function provisionDatabase(): void {
  const sql = [
    "CREATE USER IF NOT EXISTS 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    "ALTER USER 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    'DROP DATABASE IF EXISTS hp_auth_test',
    'CREATE DATABASE hp_auth_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci',
    "GRANT ALL PRIVILEGES ON hp_auth_test.* TO 'hp'@'127.0.0.1'",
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

async function adminCookie(): Promise<string> {
  const login = await post('/api/auth/login', { username: 'admin', password });
  assert.equal(login.status, 200);
  const cookie = sessionCookie(login);
  assert.ok(cookie);
  return cookie;
}

function post(path: string, body: unknown, extra?: HeadersInit | string): Promise<Response> {
  const headers = new Headers({ 'content-type': 'application/json' });
  if (typeof extra === 'string') headers.set('cookie', extra);
  else if (extra) new Headers(extra).forEach((value, key) => headers.set(key, value));
  return fetch(`${base}${path}`, { method: 'POST', headers, body: JSON.stringify(body) });
}

function send(path: string, cookie: string, method: string, body?: unknown): Promise<Response> {
  return fetch(`${base}${path}`, {
    method,
    headers: {
      cookie: pair(cookie),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function sessionCookie(response: Response): string | undefined {
  return setCookies(response).find((line) => line.startsWith(`${SESSION_COOKIE}=`));
}

function setCookies(response: Response): string[] {
  return typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
}

function pair(setCookie: string): string {
  return setCookie.split(';')[0] ?? '';
}

function tokenFrom(raw: string): string {
  const decoded = raw
    .replace(/=\r?\n/g, '')
    .replace(/=([0-9A-Fa-f]{2})/g, (_, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    );
  const match = decoded.match(/passwort-zuruecksetzen\?token=([A-Za-z0-9_-]+)/);
  return match?.[1] ?? '';
}

function restore(name: 'HP_CONFIG_PATH' | 'HP_WEB_ROOT' | 'TZ', value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name];
    return;
  }
  process.env[name] = value;
}
