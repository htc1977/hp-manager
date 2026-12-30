import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import type {
  AnamnesisDetail,
  AnamnesisRecord,
  PatientDetail,
  PatientRecord,
  PortalAnamnesis,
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
import { PORTAL_SESSION_COOKIE, SESSION_COOKIE } from '../auth/session.middleware';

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

const templateFields = [
  { key: 'f1', label: 'Beschwerden', type: 'text', required: true, options: [] },
  { key: 'f2', label: 'Schlaf', type: 'select', required: true, options: ['gut', 'schlecht'] },
];

before(async () => {
  provisionDatabase();
  scratch = mkdtempSync(join(tmpdir(), 'hp-portal-'));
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
  database: hp_portal_test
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

describe('Anamnese im Portal', { concurrency: 1 }, () => {
  it('weist zu, speichert sofort und legt je Abschluss eine Version an', async () => {
    const cookie = await adminCookie();
    const template = await createTemplate(cookie, 'Portalbogen');
    const patient = await createPatient(cookie, 'Nora Berg', 'nora.portal@praxis.test');
    sink.messages.length = 0;
    const assigned = await send(
      `/api/patients/${patient.id}/anamneses/assign`,
      cookie,
      'POST',
      { templateId: template.id },
      base,
    );
    assert.equal(assigned.status, 201);
    const anamnesis = (await assigned.json()) as AnamnesisRecord;
    assert.equal(anamnesis.portal, true);
    assert.equal(anamnesis.answers.f1, '');
    assert.equal(sink.messages.length, 1);
    const raw = sink.messages[0] ?? '';
    assert.match(raw, /nora\.portal@praxis\.test/);
    const token = tokenFrom(raw);
    assert.ok(token);

    const login = await post('/api/portal/login', { token });
    assert.equal(login.status, 200);
    const principal = (await login.json()) as PortalPrincipal;
    assert.equal(principal.patientId, patient.id);
    assert.equal(principal.name, 'Nora Berg');
    const portalCookie = portalSessionCookie(login);
    assert.ok(portalCookie);
    const staffBlocked = await fetch(`${base}/api/patients`, {
      headers: { cookie: pair(portalCookie) },
    });
    assert.equal(staffBlocked.status, 401);
    const portalBlocked = await fetch(`${base}/api/portal/anamneses`, {
      headers: { cookie: pair(cookie) },
    });
    assert.equal(portalBlocked.status, 401);

    const again = await post('/api/portal/login', { token });
    assert.equal(again.status, 422);

    const listed = await fetch(`${base}/api/portal/anamneses`, {
      headers: { cookie: pair(portalCookie) },
    });
    assert.equal(listed.status, 200);
    const saved = await send(`/api/portal/anamneses/${anamnesis.id}`, portalCookie, 'PATCH', {
      answers: { f1: 'Druck im Kopf' },
    });
    assert.equal(saved.status, 200);
    const reloaded = await fetch(`${base}/api/portal/anamneses/${anamnesis.id}`, {
      headers: { cookie: pair(portalCookie) },
    });
    const open = (await reloaded.json()) as PortalAnamnesis;
    assert.equal(open.answers.f1, 'Druck im Kopf');
    assert.equal(open.answers.f2, '');

    const beforeFinish = (await (
      await fetch(`${base}/api/anamneses/${anamnesis.id}`, { headers: { cookie: pair(cookie) } })
    ).json()) as AnamnesisDetail;
    assert.equal(beforeFinish.versions.length, 0);
    const indicators = async () =>
      (
        (await (
          await fetch(`${base}/api/patients/${patient.id}`, { headers: { cookie: pair(cookie) } })
        ).json()) as PatientDetail
      ).indicators;
    const pending = await indicators();
    assert.equal(pending.openAnamneses, 1);
    assert.deepEqual(pending.openAnamnesisItems, [
      { id: anamnesis.id, templateName: 'Portalbogen' },
    ]);

    const finished = await send(
      `/api/portal/anamneses/${anamnesis.id}/finish`,
      portalCookie,
      'POST',
      {
        answers: { f1: 'Druck im Kopf', f2: 'schlecht' },
      },
    );
    assert.equal(finished.status, 200);
    const firstVersion = (await (
      await fetch(`${base}/api/anamneses/${anamnesis.id}`, { headers: { cookie: pair(cookie) } })
    ).json()) as AnamnesisDetail;
    assert.equal(firstVersion.versions.length, 1);
    assert.equal((await indicators()).openAnamneses, 0);
    assert.equal(firstVersion.versions[0]?.answers.f1, 'Druck im Kopf');
    assert.equal(firstVersion.answers.f2, 'schlecht');

    const edited = await send(`/api/portal/anamneses/${anamnesis.id}`, portalCookie, 'PATCH', {
      answers: { f1: 'Druck lässt nach', f2: 'gut' },
    });
    assert.equal(edited.status, 200);
    const kept = (await (
      await fetch(`${base}/api/anamneses/${anamnesis.id}`, { headers: { cookie: pair(cookie) } })
    ).json()) as AnamnesisDetail;
    assert.equal(kept.versions.length, 1);
    assert.equal(kept.versions[0]?.answers.f1, 'Druck im Kopf');
    assert.equal(kept.answers.f1, 'Druck lässt nach');

    const second = await send(
      `/api/portal/anamneses/${anamnesis.id}/finish`,
      portalCookie,
      'POST',
      {
        answers: { f1: 'Druck lässt nach', f2: 'gut' },
      },
    );
    assert.equal(second.status, 200);
    const compared = (await (
      await fetch(`${base}/api/anamneses/${anamnesis.id}`, { headers: { cookie: pair(cookie) } })
    ).json()) as AnamnesisDetail;
    assert.equal(compared.versions.length, 2);
    assert.equal(compared.versions[0]?.answers.f1, 'Druck lässt nach');
    assert.equal(compared.versions[1]?.answers.f1, 'Druck im Kopf');
    assert.notEqual(compared.versions[0]?.at, compared.versions[1]?.at);
  });

  it('weist ohne gültige E-Mail nichts zu und versendet keine Mail', async () => {
    const cookie = await adminCookie();
    const template = await createTemplate(cookie, 'Ohne Mail');
    const patient = await createPatient(cookie, 'Leer Post', 'leer.post@praxis.test');
    await prisma.patient.update({ where: { id: patient.id }, data: { email: 'kein-mail' } });
    sink.messages.length = 0;
    const rejected = await send(
      `/api/patients/${patient.id}/anamneses/assign`,
      cookie,
      'POST',
      { templateId: template.id },
      base,
    );
    assert.equal(rejected.status, 422);
    const message = await messageOf(rejected);
    assert.match(message, /gültige E-Mail/);
    assert.equal(sink.messages.length, 0);
    const rows = await prisma.anamnesis.count({ where: { patientId: patient.id } });
    assert.equal(rows, 0);
  });

  it('fängt die Einladung im Versand-Debugmodus ab', async () => {
    const cookie = await adminCookie();
    const template = await createTemplate(cookie, 'Debugbogen');
    const patient = await createPatient(cookie, 'Debug Fall', 'debug.fall@praxis.test');
    const enabled = await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: true });
    assert.equal(enabled.status, 200);
    sink.messages.length = 0;
    mkdirSync(MAIL_DEBUG_DIR, { recursive: true });
    const before = new Set(readdirSync(MAIL_DEBUG_DIR));
    try {
      const assigned = await send(
        `/api/patients/${patient.id}/anamneses/assign`,
        cookie,
        'POST',
        { templateId: template.id },
        base,
      );
      assert.equal(assigned.status, 201);
      assert.equal(sink.messages.length, 0);
      const created = readdirSync(MAIL_DEBUG_DIR).filter((name) => !before.has(name));
      assert.equal(created.length >= 1, true);
      const body = created
        .map((name) => readFileSync(join(MAIL_DEBUG_DIR, name), 'utf8'))
        .join('\n');
      assert.match(body, /debug\.fall@praxis\.test/);
      assert.match(body, /\/portal\/anmelden\?token=/);
    } finally {
      await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: false });
    }
  });
});

function provisionDatabase(): void {
  const sql = [
    "CREATE USER IF NOT EXISTS 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    "ALTER USER 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    'DROP DATABASE IF EXISTS hp_portal_test',
    'CREATE DATABASE hp_portal_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci',
    "GRANT ALL PRIVILEGES ON hp_portal_test.* TO 'hp'@'127.0.0.1'",
    'FLUSH PRIVILEGES',
  ].join('; ');
  execFileSync('sudo', ['mysql', '--socket=/var/run/mysqld/mysqld.sock', '-e', sql], {
    stdio: 'inherit',
  });
}

async function createTemplate(cookie: string, name: string): Promise<{ id: number }> {
  const response = await send('/api/admin/anamnesis-templates', cookie, 'POST', {
    name,
    fields: templateFields,
  });
  assert.equal(response.status, 201);
  return (await response.json()) as { id: number };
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
  assert.equal(response.status, 201);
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
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function send(
  path: string,
  cookie: string,
  method: string,
  body?: unknown,
  origin?: string,
): Promise<Response> {
  return fetch(`${base}${path}`, {
    method,
    headers: {
      cookie: pair(cookie),
      ...(origin ? { origin } : {}),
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

function tokenFrom(raw: string): string {
  const decoded = raw
    .replace(/=\r?\n/g, '')
    .replace(/=([0-9A-Fa-f]{2})/g, (_, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    );
  const match = decoded.match(/portal\/anmelden\?token=([A-Za-z0-9_-]+)/);
  return match?.[1] ?? '';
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

function restore(name: 'HP_CONFIG_PATH' | 'HP_WEB_ROOT' | 'TZ', value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name];
    return;
  }
  process.env[name] = value;
}
