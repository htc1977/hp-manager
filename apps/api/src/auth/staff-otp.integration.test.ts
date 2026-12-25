import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { PrismaClient } from '@prisma/client';
import type { INestApplication } from '@nestjs/common';
import { createApplication } from '../create-application';
import { loadConfig } from '../config/load-config';
import { prepareDatabase } from '../prisma/prepare-database';
import { databaseUrl } from '../prisma/database-url';
import { SESSION_COOKIE } from './session.middleware';
import { totpCode } from './totp';

const password = 'korr3ktes-passwort';
const dbPassword = 'hp-local-dev';
const originals = {
  config: process.env.HP_CONFIG_PATH,
  web: process.env.HP_WEB_ROOT,
  tz: process.env.TZ,
  otp: process.env.DISABLE_OTP,
};

let app: INestApplication;
let base: string;
let scratch: string;
let prisma: PrismaClient;

before(async () => {
  provisionDatabase();
  scratch = mkdtempSync(join(tmpdir(), 'hp-auth-otp-'));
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
  database: hp_otp_test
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
  delete process.env.DISABLE_OTP;
  await prepareDatabase();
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
  await app?.close();
  restore('HP_CONFIG_PATH', originals.config);
  restore('HP_WEB_ROOT', originals.web);
  restore('TZ', originals.tz);
  restore('DISABLE_OTP', originals.otp);
  if (scratch) rmSync(scratch, { recursive: true, force: true });
});

describe('Mitarbeiter-OTP', { concurrency: 1 }, () => {
  it('aktiviert OTP per Authenticator erst nach korrektem Code', async () => {
    const cookie = await loginCookie();
    const setup = await send('/api/auth/otp/setup', cookie, 'POST', { method: 'totp' });
    assert.equal(setup.status, 201);
    const body = (await setup.json()) as { secret?: string; otpauthUrl?: string };
    assert.ok(body.secret);
    assert.ok(body.otpauthUrl);
    assert.match(body.otpauthUrl, /^otpauth:\/\/totp\//);

    const stored = await prisma.user.findUnique({ where: { username: 'admin' } });
    assert.ok(stored);
    assert.equal(stored.otpMethod, null);
    assert.equal(stored.otpPendingSecretCipher?.includes(body.secret ?? ''), false);
    assert.equal((stored.otpPendingSecretCipher ?? '').startsWith('v1.'), true);

    const wrong = await send('/api/auth/otp/confirm', cookie, 'POST', { code: '000000' });
    assert.equal(wrong.status, 422);
    const stillOff = (await (
      await fetch(`${base}/api/auth/otp`, { headers: { cookie: pair(cookie) } })
    ).json()) as { enabled: boolean };
    assert.equal(stillOff.enabled, false);

    const confirm = await send('/api/auth/otp/confirm', cookie, 'POST', {
      code: totpCode(body.secret ?? ''),
    });
    assert.equal(confirm.status, 201);
    const enabled = (await confirm.json()) as { enabled: boolean; method: string };
    assert.equal(enabled.enabled, true);
    assert.equal(enabled.method, 'totp');
    const after = await prisma.user.findUnique({ where: { username: 'admin' } });
    assert.equal(after?.otpSecretCipher?.includes(body.secret ?? ''), false);
    assert.equal((after?.otpSecretCipher ?? '').startsWith('v1.'), true);

    const me = await fetch(`${base}/api/auth/me`, { headers: { cookie: pair(cookie) } });
    assert.equal(me.status, 200);

    const blocked = await post('/api/auth/login', { username: 'admin', password });
    assert.equal(blocked.status, 200);
    const challenge = (await blocked.json()) as { otpRequired?: boolean; method?: string };
    assert.equal(challenge.otpRequired, true);
    assert.equal(challenge.method, 'totp');
    const pendingCookie = sessionCookie(blocked);
    assert.ok(pendingCookie);
    const noSession = await fetch(`${base}/api/auth/me`, {
      headers: { cookie: pair(pendingCookie) },
    });
    assert.equal(noSession.status, 401);

    const badOtp = await post('/api/auth/login/otp', { code: '000000' }, pair(pendingCookie));
    assert.equal(badOtp.status, 401);

    const second = await post('/api/auth/login', { username: 'admin', password });
    const secondCookie = sessionCookie(second);
    assert.ok(secondCookie);
    const ok = await post(
      '/api/auth/login/otp',
      { code: totpCode(body.secret ?? '') },
      pair(secondCookie),
    );
    assert.equal(ok.status, 200);
    assert.equal(((await ok.json()) as { username: string }).username, 'admin');
  });

  it('aktiviert OTP per E-Mail und verlangt den Code beim Login', async () => {
    await disableCurrent();
    const cookie = await loginCookie();
    const debug = await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: true });
    assert.equal(debug.status, 200);

    const setup = await send('/api/auth/otp/setup', cookie, 'POST', { method: 'email' });
    assert.equal(setup.status, 201);
    const pending = await prisma.user.findUnique({ where: { username: 'admin' } });
    assert.equal(pending?.otpMethod, null);
    const code = latestStaffCode();
    assert.match(code, /^\d{6}$/);
    assert.equal(pending?.otpPendingCodeHash?.includes(code), false);

    const wrong = await send('/api/auth/otp/confirm', cookie, 'POST', { code: '000000' });
    assert.equal(wrong.status, 422);

    const again = await send('/api/auth/otp/setup', cookie, 'POST', { method: 'email' });
    assert.equal(again.status, 201);
    const fresh = latestStaffCode();
    const confirm = await send('/api/auth/otp/confirm', cookie, 'POST', { code: fresh });
    assert.equal(confirm.status, 201);
    assert.equal(((await confirm.json()) as { method: string }).method, 'email');

    const login = await post('/api/auth/login', { username: 'admin', password });
    const challenge = (await login.json()) as { otpRequired?: boolean; method?: string };
    assert.equal(challenge.otpRequired, true);
    assert.equal(challenge.method, 'email');
    const pendingCookie = sessionCookie(login);
    assert.ok(pendingCookie);
    const mailed = latestStaffCode();
    const denied = await post('/api/auth/login/otp', { code: '111111' }, pair(pendingCookie));
    assert.equal(denied.status, 401);
    const retry = await post('/api/auth/login', { username: 'admin', password });
    const retryCookie = sessionCookie(retry);
    assert.ok(retryCookie);
    const accepted = await post(
      '/api/auth/login/otp',
      { code: latestStaffCode() },
      pair(retryCookie),
    );
    assert.equal(accepted.status, 200);
    void mailed;
  });

  it('überspringt OTP bei DISABLE_OTP und verlangt es danach wieder', async () => {
    const before = await prisma.user.findUnique({ where: { username: 'admin' } });
    assert.equal(before?.otpMethod, 'email');

    process.env.DISABLE_OTP = 'true';
    const skipped = await post('/api/auth/login', { username: 'admin', password });
    assert.equal(skipped.status, 200);
    const user = (await skipped.json()) as { username?: string; otpRequired?: boolean };
    assert.equal(user.username, 'admin');
    assert.equal(user.otpRequired, undefined);

    delete process.env.DISABLE_OTP;
    const required = await post('/api/auth/login', { username: 'admin', password });
    assert.equal(((await required.json()) as { otpRequired?: boolean }).otpRequired, true);
  });
});

async function disableCurrent(): Promise<void> {
  const row = await prisma.user.findUnique({ where: { username: 'admin' } });
  if (!row?.otpMethod) return;
  await prisma.user.update({
    where: { username: 'admin' },
    data: {
      otpMethod: null,
      otpSecretCipher: null,
      otpEnabledAt: null,
      otpPendingMethod: null,
      otpPendingSecretCipher: null,
      otpPendingCodeHash: null,
      otpPendingExpiresAt: null,
      otpPendingAttempts: 0,
    },
  });
}

function latestStaffCode(): string {
  const files = readdirSync('/_debug')
    .filter((name) => name.startsWith('staff-otp-') && name.endsWith('.txt'))
    .sort();
  const last = files.at(-1);
  assert.ok(last);
  const raw = readFileSync(join('/_debug', last), 'utf8');
  const match = raw.match(/lautet (\d{6})/);
  return match?.[1] ?? '';
}

function provisionDatabase(): void {
  const sql = [
    "CREATE USER IF NOT EXISTS 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    "ALTER USER 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    'DROP DATABASE IF EXISTS hp_otp_test',
    'CREATE DATABASE hp_otp_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci',
    "GRANT ALL PRIVILEGES ON hp_otp_test.* TO 'hp'@'127.0.0.1'",
    'FLUSH PRIVILEGES',
  ].join('; ');
  execFileSync('sudo', ['mysql', '--socket=/var/run/mysqld/mysqld.sock', '-e', sql], {
    stdio: 'inherit',
  });
}

async function loginCookie(): Promise<string> {
  const login = await post('/api/auth/login', { username: 'admin', password });
  assert.equal(login.status, 200);
  const cookie = sessionCookie(login);
  assert.ok(cookie);
  return cookie;
}

function post(path: string, body: unknown, cookie?: string): Promise<Response> {
  const headers = new Headers({ 'content-type': 'application/json' });
  if (cookie) headers.set('cookie', cookie);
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

function restore(
  name: 'HP_CONFIG_PATH' | 'HP_WEB_ROOT' | 'TZ' | 'DISABLE_OTP',
  value: string | undefined,
): void {
  if (value === undefined) {
    delete process.env[name];
    return;
  }
  process.env[name] = value;
}
