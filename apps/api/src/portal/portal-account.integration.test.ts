import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import type {
  PatientRecord,
  PortalAccountStatus,
  PortalInvoice,
  PortalPrincipal,
} from '@hp/shared';
import { PrismaClient } from '@prisma/client';
import { SMTPServer } from 'smtp-server';
import type { INestApplication } from '@nestjs/common';
import { createApplication } from '../create-application';
import { loadConfig } from '../config/load-config';
import { prepareDatabase } from '../prisma/prepare-database';
import { databaseUrl } from '../prisma/database-url';
import { MAIL_DEBUG_DIR } from '../mail/smtp-mailer';
import { PORTAL_CODE_LIMIT } from '../auth/login-throttle';
import { PORTAL_SESSION_COOKIE, SESSION_COOKIE } from '../auth/session.middleware';
import { readdirSync } from 'node:fs';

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
  scratch = mkdtempSync(join(tmpdir(), 'hp-portal-account-'));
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
  database: hp_portal_account_test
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

describe('Patientenportal', { concurrency: 1 }, () => {
  it('bestätigt die E-Mail, meldet per Code an und zeigt nur eigene Daten', async () => {
    const cookie = await adminCookie();
    const mira = await createPatient(cookie, 'Mira Holz', 'mira.holz@praxis.test');
    const lars = await createPatient(cookie, 'Lars Holm', 'lars.holm@praxis.test');
    await seedVisit(mira, 'Erstgespräch', false);
    await seedVisit(mira, 'Gelöscht', true);
    await seedVisit(lars, 'Fremdtermin', false);
    const miraInvoice = await seedInvoice(mira.id, '80.00');
    const larsInvoice = await seedInvoice(lars.id, '40.00');
    const released = await uploadDocument(cookie, mira.id, 'Labor', pdfBytes(), true);
    await uploadDocument(cookie, mira.id, 'Intern', pdfBytes(), false);
    const foreign = await uploadDocument(cookie, lars.id, 'Fremdakte', pdfBytes(), true);

    sink.messages.length = 0;
    const invited = await send(`/api/patients/${mira.id}/portal-invite`, cookie, 'POST');
    assert.equal(invited.status, 200);
    const status = (await invited.json()) as PortalAccountStatus;
    assert.equal(status.state, 'invited');
    assert.equal(sink.messages.length, 1);
    const firstToken = tokenFrom(sink.messages[0] ?? '', 'einladung');
    assert.ok(firstToken);

    sink.messages.length = 0;
    const again = await send(`/api/patients/${mira.id}/portal-invite`, cookie, 'POST');
    assert.equal(again.status, 200);
    const secondToken = tokenFrom(sink.messages[0] ?? '', 'einladung');
    assert.notEqual(secondToken, firstToken);
    const stale = await post('/api/portal/confirm', { token: firstToken });
    assert.equal(stale.status, 422);

    sink.messages.length = 0;
    const beforeConfirm = await post('/api/portal/login-code', {
      email: 'mira.holz@praxis.test',
    });
    assert.equal(beforeConfirm.status, 200);
    const notice = ((await beforeConfirm.json()) as { message: string }).message;
    assert.equal(sink.messages.length, 0);

    const confirmed = await post('/api/portal/confirm', { token: secondToken });
    assert.equal(confirmed.status, 200);
    assert.equal(((await confirmed.json()) as { email: string }).email.length > 0, true);
    const reused = await post('/api/portal/confirm', { token: secondToken });
    assert.equal(reused.status, 422);

    sink.messages.length = 0;
    const unknown = await post('/api/portal/login-code', { email: 'niemand@praxis.test' });
    assert.equal(unknown.status, 200);
    assert.equal(((await unknown.json()) as { message: string }).message, notice);
    assert.equal(sink.messages.length, 0);
    const unknownAgain = await post('/api/portal/login-code', { email: 'niemand@praxis.test' });
    assert.equal(unknownAgain.status, 200);
    assert.match(((await unknownAgain.json()) as { message: string }).message, /eine Minute/);
    assert.equal(sink.messages.length, 0);

    const requested = await post('/api/portal/login-code', { email: 'Mira.Holz@praxis.test' });
    assert.equal(requested.status, 200);
    assert.equal(((await requested.json()) as { message: string }).message, notice);
    assert.equal(sink.messages.length, 1);
    const code = codeFrom(sink.messages[0] ?? '');
    assert.match(code, /^\d{6}$/);
    const wrongCode = code === '000000' ? '000001' : '000000';
    const wrong = await post('/api/portal/login', {
      email: 'mira.holz@praxis.test',
      code: wrongCode,
    });
    assert.equal(wrong.status, 401);
    assert.equal(portalSessionCookie(wrong), undefined);

    await prisma.portalLoginCode.updateMany({
      where: { account: { patientId: mira.id }, usedAt: null },
      data: {
        expiresAt: new Date('2020-01-01T00:00:00.000Z'),
        createdAt: new Date(Date.now() - 61_000),
      },
    });
    const expired = await post('/api/portal/login', {
      email: 'mira.holz@praxis.test',
      code,
    });
    assert.equal(expired.status, 401);
    assert.equal(portalSessionCookie(expired), undefined);

    sink.messages.length = 0;
    const freshRequest = await post('/api/portal/login-code', { email: 'mira.holz@praxis.test' });
    assert.equal(freshRequest.status, 200);
    const fresh = codeFrom(sink.messages[0] ?? '');
    const byPassword = await post('/api/portal/login', {
      email: 'mira.holz@praxis.test',
      password: 'irgendein-passwort',
    });
    assert.equal(byPassword.status, 400);
    assert.equal(portalSessionCookie(byPassword), undefined);
    const login = await post('/api/portal/login', {
      email: 'mira.holz@praxis.test',
      code: fresh,
    });
    assert.equal(login.status, 200);
    const principal = (await login.json()) as PortalPrincipal;
    assert.equal(principal.patientId, mira.id);
    const portalCookie = portalSessionCookie(login);
    assert.ok(portalCookie);
    assert.match(portalCookie, /httponly/i);
    const spent = await post('/api/portal/login', {
      email: 'mira.holz@praxis.test',
      code: fresh,
    });
    assert.equal(spent.status, 401);
    assert.equal(portalSessionCookie(spent), undefined);
    const resetGone = await post('/api/portal/password-reset', {
      email: 'mira.holz@praxis.test',
    });
    assert.equal(resetGone.status, 404);

    const staffBlocked = await fetch(`${base}/api/patients/${mira.id}`, {
      headers: { cookie: pair(portalCookie) },
    });
    assert.equal(staffBlocked.status, 401);
    const writeBlocked = await send(`/api/patients/${mira.id}`, portalCookie, 'PATCH', {
      name: 'Geändert',
    });
    assert.equal(writeBlocked.status, 401);
    const portalBlocked = await fetch(`${base}/api/portal/invoices`, {
      headers: { cookie: pair(cookie) },
    });
    assert.equal(portalBlocked.status, 401);
    const staffStill = await fetch(`${base}/api/auth/me`, {
      headers: { cookie: `${pair(cookie)}; ${pair(portalCookie)}` },
    });
    assert.equal(staffStill.status, 200);

    const appointments = await fetch(`${base}/api/portal/appointments`, {
      headers: { cookie: pair(portalCookie) },
    });
    assert.equal(appointments.status, 200);
    const visits = (await appointments.json()) as { title: string }[];
    assert.deepEqual(
      visits.map((visit) => visit.title),
      ['Erstgespräch'],
    );
    assert.equal('notes' in (visits[0] ?? {}), false);

    const invoices = await fetch(`${base}/api/portal/invoices`, {
      headers: { cookie: pair(portalCookie) },
    });
    const listed = (await invoices.json()) as PortalInvoice[];
    assert.equal(listed.length, 1);
    assert.equal(listed[0]?.number, miraInvoice.number);
    assert.equal(listed[0]?.grossAmount, '80.00');
    const pdf = await fetch(`${base}/api/portal/invoices/${miraInvoice.id}/pdf`, {
      headers: { cookie: pair(portalCookie) },
    });
    assert.equal(pdf.status, 200);
    const bytes = Buffer.from(await pdf.arrayBuffer());
    assert.equal(bytes.subarray(0, 5).toString('latin1'), '%PDF-');
    assert.match(pdf.headers.get('content-disposition') ?? '', /attachment/);
    const foreignPdf = await fetch(`${base}/api/portal/invoices/${larsInvoice.id}/pdf`, {
      headers: { cookie: pair(portalCookie) },
    });
    assert.equal(foreignPdf.status, 404);

    const documents = await fetch(`${base}/api/portal/documents`, {
      headers: { cookie: pair(portalCookie) },
    });
    const files = (await documents.json()) as { id: number; title: string }[];
    assert.deepEqual(
      files.map((file) => file.title),
      ['Labor'],
    );
    const download = await fetch(`${base}/api/portal/documents/${released.id}/file`, {
      headers: { cookie: pair(portalCookie) },
    });
    assert.equal(download.status, 200);
    assert.equal(
      Buffer.from(await download.arrayBuffer())
        .subarray(0, 5)
        .toString('latin1'),
      '%PDF-',
    );
    const hidden = await fetch(`${base}/api/portal/documents/${foreign.id}/file`, {
      headers: { cookie: pair(portalCookie) },
    });
    assert.equal(hidden.status, 404);

    const active = await send(`/api/patients/${mira.id}/portal-invite`, cookie, 'POST');
    assert.equal(active.status, 422);
    assert.match(await messageOf(active), /schon eingerichtet/);
  });

  it('sperrt den Code nach fünf Fehlversuchen und lässt einen neuen zu', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Ruth Kern', 'ruth.kern@praxis.test');
    sink.messages.length = 0;
    const invited = await send(`/api/patients/${patient.id}/portal-invite`, cookie, 'POST');
    assert.equal(invited.status, 200);
    const token = tokenFrom(sink.messages[0] ?? '', 'einladung');
    assert.equal((await post('/api/portal/confirm', { token })).status, 200);

    sink.messages.length = 0;
    await post('/api/portal/login-code', { email: 'ruth.kern@praxis.test' });
    const first = codeFrom(sink.messages[0] ?? '');
    const cooldown = await post('/api/portal/login-code', { email: 'ruth.kern@praxis.test' });
    assert.equal(cooldown.status, 200);
    assert.match(((await cooldown.json()) as { message: string }).message, /eine Minute/);
    assert.equal(sink.messages.length, 1);
    await agePortalCodes('ruth.kern@praxis.test', 61_000);
    sink.messages.length = 0;
    await post('/api/portal/login-code', { email: 'ruth.kern@praxis.test' });
    const second = codeFrom(sink.messages[0] ?? '');
    assert.notEqual(second, first);
    const replaced = await post('/api/portal/login', {
      email: 'ruth.kern@praxis.test',
      code: first,
    });
    assert.equal(replaced.status, 401);
    assert.equal(portalSessionCookie(replaced), undefined);

    const wrong = second === '111111' ? '222222' : '111111';
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const rejected = await post('/api/portal/login', {
        email: 'ruth.kern@praxis.test',
        code: wrong,
      });
      assert.equal(rejected.status, 401);
      assert.equal(portalSessionCookie(rejected), undefined);
    }
    const locked = await post('/api/portal/login', {
      email: 'ruth.kern@praxis.test',
      code: second,
    });
    assert.equal(locked.status, 401);
    assert.equal(portalSessionCookie(locked), undefined);

    await agePortalCodes('ruth.kern@praxis.test', 61_000);
    sink.messages.length = 0;
    const blocked = await post('/api/portal/login-code', { email: 'ruth.kern@praxis.test' });
    assert.equal(blocked.status, 200);
    const blockedMessage = ((await blocked.json()) as { message: string }).message;
    assert.equal(blockedMessage, PORTAL_CODE_LIMIT);
    assert.equal(blockedMessage.includes('Fehlversuche'), false);
    assert.equal(sink.messages.length, 0);

    await agePortalCodes('ruth.kern@praxis.test', 16 * 60_000);
    sink.messages.length = 0;
    await post('/api/portal/login-code', { email: 'ruth.kern@praxis.test' });
    const fresh = codeFrom(sink.messages[0] ?? '');
    const login = await post('/api/portal/login', {
      email: 'ruth.kern@praxis.test',
      code: fresh,
    });
    assert.equal(login.status, 200);
    assert.ok(portalSessionCookie(login));
  });

  it('begrenzt die Zahl neuer Portal-Codes je Zeitfenster', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Limit Konto', 'limit.konto@praxis.test');
    sink.messages.length = 0;
    const invited = await send(`/api/patients/${patient.id}/portal-invite`, cookie, 'POST');
    assert.equal(invited.status, 200);
    const token = tokenFrom(sink.messages[0] ?? '', 'einladung');
    assert.equal((await post('/api/portal/confirm', { token })).status, 200);

    for (let count = 0; count < 5; count += 1) {
      sink.messages.length = 0;
      const requested = await post('/api/portal/login-code', { email: 'limit.konto@praxis.test' });
      assert.equal(requested.status, 200);
      assert.equal(sink.messages.length, 1);
      await agePortalCodes('limit.konto@praxis.test', 61_000);
    }
    sink.messages.length = 0;
    const limited = await post('/api/portal/login-code', { email: 'limit.konto@praxis.test' });
    assert.equal(limited.status, 200);
    assert.match(((await limited.json()) as { message: string }).message, /Zu viele Codes/);
    assert.equal(sink.messages.length, 0);
  });

  it('legt ohne Mail kein Konto an und lehnt doppelte oder fehlende Adressen ab', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Ole Sand', 'ole.sand@praxis.test');
    const broken = await send('/api/admin/smtp', cookie, 'PUT', {
      host: '127.0.0.1',
      port: 1,
      secure: false,
      user: 'mailer',
      password: 'mail-geheim',
      fromAddress: 'praxis@praxis.test',
      fromName: 'Praxis',
    });
    assert.equal(broken.status, 200);
    try {
      const rejected = await send(`/api/patients/${patient.id}/portal-invite`, cookie, 'POST');
      assert.equal(rejected.status, 422);
      assert.match(await messageOf(rejected), /nicht versendet/);
      assert.equal(await prisma.portalAccount.count({ where: { patientId: patient.id } }), 0);
    } finally {
      const restored = await send('/api/admin/smtp', cookie, 'PUT', {
        host: '127.0.0.1',
        port: sink.port,
        secure: false,
        user: 'mailer',
        password: 'mail-geheim',
        fromAddress: 'praxis@praxis.test',
        fromName: 'Praxis',
      });
      assert.equal(restored.status, 200);
    }

    await prisma.patient.update({ where: { id: patient.id }, data: { email: 'kein-mail' } });
    const missing = await send(`/api/patients/${patient.id}/portal-invite`, cookie, 'POST');
    assert.equal(missing.status, 422);
    await prisma.patient.update({
      where: { id: patient.id },
      data: { email: 'ole.sand@praxis.test', active: false },
    });
    const inactive = await send(`/api/patients/${patient.id}/portal-invite`, cookie, 'POST');
    assert.equal(inactive.status, 422);

    const other = await createPatient(cookie, 'Ida See', 'ida.see@praxis.test');
    sink.messages.length = 0;
    const invited = await send(`/api/patients/${other.id}/portal-invite`, cookie, 'POST');
    assert.equal(invited.status, 200);
    const twin = await createPatient(cookie, 'Ida Zwei', 'ida.see@praxis.test');
    const duplicate = await send(`/api/patients/${twin.id}/portal-invite`, cookie, 'POST');
    assert.equal(duplicate.status, 422);
    assert.match(await messageOf(duplicate), /schon als Portal-Login/);
  });

  it('fängt die Konto-Einladung im Versand-Debugmodus ab', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Debug Portal', 'debug.portal@praxis.test');
    const enabled = await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: true });
    assert.equal(enabled.status, 200);
    sink.messages.length = 0;
    mkdirSync(MAIL_DEBUG_DIR, { recursive: true });
    const before = new Set(readdirSync(MAIL_DEBUG_DIR));
    try {
      const invited = await send(`/api/patients/${patient.id}/portal-invite`, cookie, 'POST');
      assert.equal(invited.status, 200);
      assert.equal(sink.messages.length, 0);
      const created = readdirSync(MAIL_DEBUG_DIR).filter(
        (name) => name.endsWith('.txt') && !before.has(name),
      );
      assert.equal(created.length, 1);
      const raw = readFileSync(join(MAIL_DEBUG_DIR, created[0] ?? ''), 'utf8');
      assert.match(raw, /debug\.portal@praxis\.test/);
      assert.match(raw, /portal\/einladung\?token=/);
      const token = tokenFrom(raw, 'einladung');
      assert.equal((await post('/api/portal/confirm', { token })).status, 200);
      const beforeCode = new Set(readdirSync(MAIL_DEBUG_DIR));
      sink.messages.length = 0;
      const requested = await post('/api/portal/login-code', {
        email: 'debug.portal@praxis.test',
      });
      assert.equal(requested.status, 200);
      assert.equal(sink.messages.length, 0);
      const codeFiles = readdirSync(MAIL_DEBUG_DIR).filter(
        (name) => name.endsWith('.txt') && !beforeCode.has(name),
      );
      assert.equal(codeFiles.length, 1);
      const codeRaw = readFileSync(join(MAIL_DEBUG_DIR, codeFiles[0] ?? ''), 'utf8');
      assert.match(codeRaw, /debug\.portal@praxis\.test/);
      assert.match(codeRaw, /keine Mail an die Patientenadresse/);
      const code = codeFrom(codeRaw);
      const login = await post('/api/portal/login', {
        email: 'debug.portal@praxis.test',
        code,
      });
      assert.equal(login.status, 200);
      assert.match(portalSessionCookie(login) ?? '', /httponly/i);
      const spent = await post('/api/portal/login', {
        email: 'debug.portal@praxis.test',
        code,
      });
      assert.equal(spent.status, 401);
      assert.equal(portalSessionCookie(spent), undefined);
    } finally {
      await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: false });
    }
  });
});

function pdfBytes(): Buffer {
  return Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
}

async function seedVisit(patient: PatientRecord, title: string, deleted: boolean): Promise<void> {
  const now = new Date();
  await prisma.appointment.create({
    data: {
      patientId: patient.id,
      title,
      startsAt: new Date('2026-12-20T09:00:00.000Z'),
      endsAt: new Date('2026-12-20T09:45:00.000Z'),
      status: deleted ? 'externally_deleted' : 'confirmed',
      uid: `portal-${patient.id}-${title}`,
      createdAt: now,
      updatedAt: now,
    },
  });
}

async function seedInvoice(
  patientId: number,
  gross: string,
): Promise<{ id: number; number: string }> {
  const directory = join(scratch, 'invoices', '2026');
  mkdirSync(directory, { recursive: true });
  const number = `RE-2026-${patientId}`;
  const pdfPath = join(directory, `${number}.pdf`);
  writeFileSync(pdfPath, pdfBytes());
  const row = await prisma.invoice.create({
    data: {
      patientId,
      number,
      sequence: patientId,
      issuedOn: new Date('2026-12-01T00:00:00.000Z'),
      dueOn: new Date('2026-12-15T00:00:00.000Z'),
      title: 'Behandlung',
      exemptNet: gross,
      taxableNet: '0.00',
      vatAmount: '0.00',
      grossAmount: gross,
      smallBusiness: false,
      parties: {},
      pdfPath,
      yamlPath: pdfPath,
      downloadToken: randomUUID(),
      createdAt: new Date(),
    },
  });
  return { id: row.id, number: row.number };
}

async function uploadDocument(
  cookie: string,
  patientId: number,
  title: string,
  bytes: Buffer,
  released: boolean,
): Promise<{ id: number }> {
  const form = new FormData();
  form.set('title', title);
  form.set('file', new Blob([bytes]), `${title}.pdf`);
  const response = await fetch(`${base}/api/patients/${patientId}/documents`, {
    method: 'POST',
    headers: { cookie: pair(cookie) },
    body: form,
  });
  assert.equal(response.status, 201);
  const created = (await response.json()) as { id: number; released: boolean };
  assert.equal(created.released, false);
  if (!released) return created;
  const patched = await send(
    `/api/patients/${patientId}/documents/${created.id}`,
    cookie,
    'PATCH',
    { released: true },
  );
  assert.equal(patched.status, 200);
  return created;
}

async function agePortalCodes(email: string, agoMs: number): Promise<void> {
  const account = await prisma.portalAccount.findUnique({
    where: { emailKey: email.trim().toLowerCase() },
  });
  if (!account) return;
  await prisma.portalLoginCode.updateMany({
    where: { accountId: account.id },
    data: { createdAt: new Date(Date.now() - agoMs) },
  });
}

function codeFrom(raw: string): string {
  const decoded = raw
    .replace(/=\r?\n/g, '')
    .replace(/=([0-9A-Fa-f]{2})/g, (_, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    );
  const match = decoded.match(/lautet (\d{6})/);
  return match?.[1] ?? '';
}

function provisionDatabase(): void {
  const sql = [
    "CREATE USER IF NOT EXISTS 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    "ALTER USER 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    'DROP DATABASE IF EXISTS hp_portal_account_test',
    'CREATE DATABASE hp_portal_account_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci',
    "GRANT ALL PRIVILEGES ON hp_portal_account_test.* TO 'hp'@'127.0.0.1'",
    'FLUSH PRIVILEGES',
  ].join('; ');
  execFileSync('sudo', ['mysql', '--socket=/var/run/mysqld/mysqld.sock', '-e', sql], {
    stdio: 'inherit',
  });
}

async function createPatient(cookie: string, name: string, email: string): Promise<PatientRecord> {
  const response = await send('/api/patients', cookie, 'POST', {
    name,
    salutation: '',
    street: 'Lindenweg',
    houseNumber: '4',
    postalCode: '10115',
    city: 'Berlin',
    email,
    phone: '',
    birthDate: '1984-03-12',
    gender: 'weiblich',
    notes: '',
  });
  assert.equal(response.status, 201, await response.clone().text());
  return (await response.json()) as PatientRecord;
}

async function adminCookie(): Promise<string> {
  const response = await post('/api/auth/login', { username: 'admin', password });
  assert.equal(response.status, 200);
  const cookie = sessionCookie(response);
  assert.ok(cookie);
  return cookie;
}

function post(path: string, body: unknown): Promise<Response> {
  return fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify(body),
  });
}

function send(path: string, cookie: string, method: string, body?: unknown): Promise<Response> {
  return fetch(`${base}${path}`, {
    method,
    headers: {
      cookie: pair(cookie),
      origin: base,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function sessionCookie(response: Response): string | undefined {
  return setCookies(response).find((line) => line.startsWith(`${SESSION_COOKIE}=`));
}

function portalSessionCookie(response: Response): string | undefined {
  return setCookies(response).find((line) => line.startsWith(`${PORTAL_SESSION_COOKIE}=`));
}

function setCookies(response: Response): string[] {
  return typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
}

function pair(setCookie: string): string {
  return setCookie.split(';')[0] ?? '';
}

function tokenFrom(raw: string, page: string): string {
  const pattern = new RegExp(`portal/${page}\\?token=([A-Za-z0-9_-]+)`);
  const unfolded = raw.replace(/=\r?\n/g, '');
  const source = /quoted-printable/i.test(raw)
    ? unfolded.replace(/=([0-9A-Fa-f]{2})/g, (_, hex: string) =>
        String.fromCharCode(Number.parseInt(hex, 16)),
      )
    : unfolded;
  return source.match(pattern)?.[1] ?? '';
}

async function messageOf(response: Response): Promise<string> {
  const payload = (await response.json()) as { message: string | string[] };
  return Array.isArray(payload.message) ? payload.message.join(' ') : payload.message;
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

describe('Token aus der Portal-Mail', () => {
  it('behält einen Token, der mit Hex-Zeichen beginnt', () => {
    const raw = ['To: debug.portal@praxis.test', '', 'portal/einladung?token=abCD12_xyz', ''].join(
      '\n',
    );
    assert.equal(tokenFrom(raw, 'einladung'), 'abCD12_xyz');
  });

  it('liest denselben Token aus quoted-printable', () => {
    const raw = [
      'Content-Transfer-Encoding: quoted-printable',
      '',
      'portal/einladung?token=3DabCD12_xyz',
      '',
    ].join('\n');
    assert.equal(tokenFrom(raw, 'einladung'), 'abCD12_xyz');
  });
});

function restore(name: 'HP_CONFIG_PATH' | 'HP_WEB_ROOT' | 'TZ', value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name];
    return;
  }
  process.env[name] = value;
}
