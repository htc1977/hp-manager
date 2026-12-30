import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import {
  MAIL_TEMPLATES,
  type MailTemplateDetail,
  type MailTemplateListItem,
  type MailTemplatePreview,
  type PatientRecord,
} from '@hp/shared';
import { PrismaClient } from '@prisma/client';
import { SMTPServer } from 'smtp-server';
import type { INestApplication } from '@nestjs/common';
import { createApplication } from '../create-application';
import { loadConfig } from '../config/load-config';
import { prepareDatabase } from '../prisma/prepare-database';
import { databaseUrl } from '../prisma/database-url';
import { sampleMail } from './mail-samples';
import { MAIL_DEBUG_DIR, SmtpMailer } from './smtp-mailer';
import { SESSION_COOKIE } from '../auth/session.middleware';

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
  scratch = mkdtempSync(join(tmpdir(), 'hp-mail-'));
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
  database: hp_mail_template_test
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

describe('E-Mail-Vorlagen', { concurrency: 1 }, () => {
  const path = '/api/admin/mail-templates';
  const own = { subject: 'Eigener Betreff', body: 'Eigener Text', closing: '' };

  it('listet alle Arten, speichert, zeigt eine Vorschau und setzt zurück', async () => {
    const cookie = await adminCookie();
    const list = (await (await send(`${path}`, cookie, 'GET')).json()) as MailTemplateListItem[];
    assert.equal(list.length, 11);
    assert.ok(list.every((item) => !item.customized));
    assert.equal((await send(`${path}/unbekannt`, cookie, 'GET')).status, 404);

    const url = `${path}/smtp_test`;
    const initial = (await (await send(url, cookie, 'GET')).json()) as MailTemplateDetail;
    assert.equal(initial.content.subject, 'SMTP-Test der Praxisverwaltung');
    const unchanged = (await (
      await send(url, cookie, 'PUT', initial.content)
    ).json()) as MailTemplateDetail;
    assert.equal(unchanged.customized, false);
    assert.equal(unchanged.audit.length, 0);

    for (const target of [
      ['PUT', url],
      ['POST', `${url}/preview`],
    ] as const) {
      const rejected = await send(target[1], cookie, target[0], { ...own, body: '{{falsch}}' });
      assert.equal(rejected.status, 422);
      assert.match(await messageOf(rejected), /\{\{falsch\}\}/);
    }

    sink.messages.length = 0;
    const preview = await send(`${url}/preview`, cookie, 'POST', own);
    assert.equal(preview.status, 200);
    const shown = (await preview.json()) as MailTemplatePreview;
    assert.equal(shown.subject, own.subject);
    assert.match(shown.html, /<!DOCTYPE html>/);
    assert.equal(sink.messages.length, 0);
    assert.equal(await prisma.mailTemplate.count(), 0);

    const saved = (await (await send(url, cookie, 'PUT', own)).json()) as MailTemplateDetail;
    assert.equal(saved.customized, true);
    assert.equal(saved.audit.length, 1);
    assert.equal((await send('/api/admin/smtp/test-mail', cookie, 'POST')).status, 200);
    assert.match(sink.messages[0] ?? '', /Subject: Eigener Betreff/);

    const reset = (await (await send(url, cookie, 'DELETE')).json()) as MailTemplateDetail;
    assert.equal(reset.customized, false);
    assert.deepEqual(reset.content, initial.content);
    assert.equal(reset.audit[0]?.after?.customized, false);
    assert.equal((await send('/api/admin/smtp/test-mail', cookie, 'POST')).status, 200);
    assert.match(sink.messages[1] ?? '', /Subject: SMTP-Test der Praxisverwaltung/);
  });

  it('wendet eigene Vorlagen beim Versand an und fällt bei Fehlern zurück', async () => {
    const cookie = await adminCookie();
    const template = await createTemplate(cookie, 'Mailbogen');
    const patient = await createPatient(cookie, 'Mia Mail', 'mia@praxis.test');
    await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: true });
    mkdirSync(MAIL_DEBUG_DIR, { recursive: true });
    const stored = async (work: () => Promise<Response>) => {
      const before = new Set(readdirSync(MAIL_DEBUG_DIR));
      assert.ok((await work()).ok);
      const name = readdirSync(MAIL_DEBUG_DIR).find(
        (file) => !before.has(file) && file.endsWith('.txt'),
      );
      assert.ok(name);
      return {
        file: join(MAIL_DEBUG_DIR, name),
        body: readFileSync(join(MAIL_DEBUG_DIR, name), 'utf8'),
      };
    };
    const assign = () =>
      send(
        `/api/patients/${patient.id}/anamneses/assign`,
        cookie,
        'POST',
        { templateId: template.id },
        base,
      );
    try {
      const first = await stored(assign);
      assert.match(first.body, /Subject: Ihr Anamnese-Bogen/);
      await send(`${path}/anamnesis_invite`, cookie, 'PUT', {
        subject: 'Bogen {{anamnese.name}}',
        body: 'Hallo {{patient.name}}',
        closing: 'Bis bald',
      });
      const second = await stored(assign);
      assert.match(second.body, /Subject: Bogen Mailbogen/);
      assert.match(second.body, /Hallo Mia Mail\n\nhttp.*\/portal\/anmelden\?token=.*\n\nBis bald/);
      assert.equal(readFileSync(first.file, 'utf8'), first.body);

      await prisma.mailTemplate.update({
        where: { kind: 'anamnesis_invite' },
        data: { body: '{{kaputt}}' },
      });
      assert.match((await stored(assign)).body, /Subject: Ihr Anamnese-Bogen/);

      await send(`${path}/portal_invite`, cookie, 'PUT', own);
      const invite = await stored(() =>
        send(`/api/patients/${patient.id}/portal-invite`, cookie, 'POST', undefined, base),
      );
      assert.match(invite.body, /Subject: Eigener Betreff/);

      // Jede Art geht über denselben Versandweg.
      const mailer = app.get(SmtpMailer, { strict: false });
      for (const item of MAIL_TEMPLATES) {
        if (item.kind === 'smtp_test' || item.kind === 'password_reset') continue;
        assert.equal((await send(`${path}/${item.kind}`, cookie, 'PUT', own)).status, 200);
        const mail = await stored(async () => {
          await mailer.sendOutgoing({ to: 'mia@praxis.test', ...sampleMail(item.kind) }, 'test');
          return new Response(null, { status: 200 });
        });
        assert.match(mail.body, /Subject: Eigener Betreff/, item.kind);
      }

      await send(`${path}/password_reset`, cookie, 'PUT', own);
      sink.messages.length = 0;
      const requested = await send(
        '/api/auth/password-reset',
        cookie,
        'POST',
        { email: 'admin@praxis.test' },
        base,
      );
      assert.equal(requested.status, 200);
      assert.match(sink.messages[0] ?? '', /Subject: Eigener Betreff/);
    } finally {
      await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: false });
    }
  });

  it('ist der Administration vorbehalten', async () => {
    const cookie = await adminCookie();
    const role = await prisma.role.findFirstOrThrow({ where: { key: 'assistent' } });
    const user = await send('/api/users', cookie, 'POST', {
      username: 'assistenz',
      displayName: 'Assistenz',
      email: 'assistenz@praxis.test',
      password: 'assistenz-passwort',
      passwordRepeat: 'assistenz-passwort',
      roleId: role.id,
    });
    assert.equal(user.status, 201);
    const other = sessionCookie(
      await post('/api/auth/login', { username: 'assistenz', password: 'assistenz-passwort' }),
    );
    assert.ok(other);
    const url = `${path}/invoice`;
    assert.equal((await send(path, other, 'GET')).status, 403);
    assert.equal((await send(url, other, 'GET')).status, 403);
    assert.equal((await send(url, other, 'PUT', own)).status, 403);
    assert.equal((await send(url, other, 'DELETE')).status, 403);
    assert.equal((await send(`${url}/preview`, other, 'POST', own)).status, 403);
  });
});

function provisionDatabase(): void {
  const sql = [
    "CREATE USER IF NOT EXISTS 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    "ALTER USER 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    'DROP DATABASE IF EXISTS hp_mail_template_test',
    'CREATE DATABASE hp_mail_template_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci',
    "GRANT ALL PRIVILEGES ON hp_mail_template_test.* TO 'hp'@'127.0.0.1'",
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

function setCookies(response: Response): string[] {
  return typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
}

function pair(setCookie: string): string {
  return setCookie.split(';')[0] ?? '';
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
