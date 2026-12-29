import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import type {
  BillableSession,
  InvoiceDetail,
  InvoiceListResponse,
  PatientDetail,
  PatientRecord,
  RoleItem,
  SessionRecord,
} from '@hp/shared';
import { PrismaClient } from '@prisma/client';
import { SMTPServer } from 'smtp-server';
import type { INestApplication } from '@nestjs/common';
import { createApplication } from '../create-application';
import { loadConfig } from '../config/load-config';
import { prepareDatabase } from '../prisma/prepare-database';
import { databaseUrl } from '../prisma/database-url';
import { DOWNLOAD_COOKIE } from '../download/download-rules';
import { MAIL_DEBUG_DIR } from '../mail/smtp-mailer';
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

const practice = {
  name: 'Praxis Nord',
  street: 'Waldweg 1',
  postalCode: '10115',
  city: 'Berlin',
  email: 'praxis@praxis.test',
  phone: '030123',
};

before(async () => {
  provisionDatabase();
  scratch = mkdtempSync(join(tmpdir(), 'hp-invoices-'));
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
  database: hp_invoice_test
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
    fromName: 'Praxis Nord',
  });
  assert.equal(smtp.status, 200);
  const bank = await send('/api/admin/invoice-settings', cookie, 'PUT', {
    smallBusiness: false,
    allowPositionVat: true,
    zugferdEnabled: false,
    paymentTermDays: 14,
    accountHolder: 'Praxis Nord',
    iban: 'DE89370400440532013000',
    bic: 'COBADEFFXXX',
    vatId: '',
  });
  assert.equal(bank.status, 200);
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

describe('Rechnungen', { concurrency: 1 }, () => {
  it('stellt eine Rechnung aus und schreibt PDF, YAML und Mail', async () => {
    const cookie = await adminCookie();
    await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: false });
    const patient = await createPatient(cookie, 'Mara Feld', 'mara.feld@praxis.test');
    sink.messages.length = 0;
    const created = await send('/api/invoices', cookie, 'POST', invoiceBody(patient.id), base);
    assert.equal(created.status, 201, await created.clone().text());
    const invoice = (await created.json()) as InvoiceDetail;
    assert.equal(invoice.parties.practice.name, 'Praxis Nord');
    assert.equal(invoice.patientName, 'Mara Feld');
    assert.equal(invoice.title, 'Behandlung Dezember');
    assert.equal(invoice.totals.grossAmount, '80.00');
    assert.equal(invoice.totals.vatAmount, '0.00');
    assert.match(invoice.taxNote, /§ 4 Nr\. 14/);
    const year = invoice.issuedOn.slice(0, 4);
    const pdf = readFileSync(join(scratch, 'invoices', year, `${invoice.number}.pdf`));
    const yaml = readFileSync(join(scratch, 'invoices', year, `${invoice.number}.yaml`), 'utf8');
    assert.equal(pdf.subarray(0, 5).toString('latin1'), '%PDF-');
    assert.match(yaml, /Behandlung Dezember/);
    assert.match(yaml, /mara\.feld@praxis\.test/);
    assert.equal(sink.messages.length, 1);
    assert.match(sink.messages[0] ?? '', /mara\.feld@praxis\.test/);
    assert.match(sink.messages[0] ?? '', new RegExp(invoice.downloadPath.replaceAll('/', '\\/')));
  });

  it('übernimmt eine Sitzung und lehnt die zweite Übernahme ab', async () => {
    const cookie = await adminCookie();
    await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: false });
    const patient = await createPatient(cookie, 'Nora Sitz', 'nora.sitz@praxis.test');
    const sessionResponse = await send(`/api/patients/${patient.id}/sessions`, cookie, 'POST', {
      date: '2026-06-01',
      durationMinutes: 50,
      content: 'Wärmflasche und Ruhe',
    });
    assert.equal(sessionResponse.status, 201);
    const session = (await sessionResponse.json()) as SessionRecord;
    const offered = (await (
      await fetch(`${base}/api/invoices/billable-sessions?patientId=${patient.id}`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as BillableSession[];
    const match = offered.find((item) => item.id === session.id);
    assert.ok(match);
    assert.equal(match?.durationMinutes, 50);
    assert.match(match?.text ?? '', /Wärmflasche/);
    sink.messages.length = 0;
    const created = await send(
      '/api/invoices',
      cookie,
      'POST',
      invoiceBody(patient.id, [
        {
          text: match?.text,
          quantity: '0.83',
          unit: 'Std.',
          unitPrice: '80.00',
          vat: false,
          sessionNoteId: session.id,
          billingMode: 'time',
          durationMinutes: 50,
        },
      ]),
      base,
    );
    assert.equal(created.status, 201, await created.clone().text());
    const invoice = (await created.json()) as InvoiceDetail;
    assert.equal(invoice.lines[0]?.unit, 'Std.');
    assert.equal(invoice.lines[0]?.quantity, '0.83');
    assert.equal(invoice.lines[0]?.sessionNoteId, session.id);
    assert.equal(invoice.lines[0]?.lineNet, '66.40');
    assert.equal(invoice.totals.grossAmount, '66.40');
    const stored = await prisma.sessionNote.findUnique({ where: { id: session.id } });
    assert.equal(stored?.billingStatus, 'billed');
    const again = (await (
      await fetch(`${base}/api/invoices/billable-sessions?patientId=${patient.id}`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as BillableSession[];
    assert.equal(
      again.some((item) => item.id === session.id),
      false,
    );
    const rejected = await send(
      '/api/invoices',
      cookie,
      'POST',
      invoiceBody(patient.id, [
        {
          text: 'noch einmal',
          quantity: '1',
          unit: 'Sitzung',
          unitPrice: '95.00',
          vat: false,
          sessionNoteId: session.id,
          billingMode: 'flat',
        },
      ]),
      base,
    );
    assert.equal(rejected.status, 409);
  });

  it('weist steuerfreie und steuerpflichtige Positionen getrennt aus', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Ole Mix', 'ole.mix@praxis.test');
    const created = await send(
      '/api/invoices',
      cookie,
      'POST',
      invoiceBody(patient.id, [
        {
          text: 'Heilbehandlung',
          quantity: '1',
          unit: 'Stück',
          unitPrice: '100.00',
          vat: false,
          sessionNoteId: null,
        },
        {
          text: 'Pflegeöl',
          quantity: '2',
          unit: 'Stück',
          unitPrice: '10.00',
          vat: true,
          sessionNoteId: null,
        },
      ]),
      base,
    );
    assert.equal(created.status, 201, await created.clone().text());
    const invoice = (await created.json()) as InvoiceDetail;
    assert.equal(invoice.totals.exemptNet, '100.00');
    assert.equal(invoice.totals.taxableNet, '20.00');
    assert.equal(invoice.totals.vatAmount, '3.80');
    assert.equal(invoice.totals.grossAmount, '123.80');
    assert.equal(invoice.lines[0]?.vat, false);
    assert.equal(invoice.lines[1]?.vat, true);
    const detail = (await (
      await fetch(`${base}/api/patients/${patient.id}`, { headers: { cookie: pair(cookie) } })
    ).json()) as PatientDetail;
    assert.equal(detail.indicators.openInvoices, 1);
  });

  it('fängt im Debugmodus Mail und Dateien ab', async () => {
    const cookie = await adminCookie();
    const enabled = await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: true });
    assert.equal(enabled.status, 200);
    const patient = await createPatient(cookie, 'Pia Debug', 'pia.debug@praxis.test');
    sink.messages.length = 0;
    mkdirSync(MAIL_DEBUG_DIR, { recursive: true });
    const before = new Set(readdirSync(MAIL_DEBUG_DIR));
    try {
      const created = await send('/api/invoices', cookie, 'POST', invoiceBody(patient.id), base);
      assert.equal(created.status, 201, await created.clone().text());
      const invoice = (await created.json()) as InvoiceDetail;
      assert.equal(sink.messages.length, 0);
      const year = invoice.issuedOn.slice(0, 4);
      const pdfPath = join(scratch, 'invoices', '_debug', year, `${invoice.number}.pdf`);
      const yamlPath = join(scratch, 'invoices', '_debug', year, `${invoice.number}.yaml`);
      assert.equal(readFileSync(pdfPath).subarray(0, 5).toString('latin1'), '%PDF-');
      assert.match(readFileSync(yamlPath, 'utf8'), /pia\.debug@praxis\.test/);
      const names = readdirSync(MAIL_DEBUG_DIR).filter((name) => !before.has(name));
      const body = names.map((name) => readFileSync(join(MAIL_DEBUG_DIR, name), 'utf8')).join('\n');
      assert.match(body, /pia\.debug@praxis\.test/);
      assert.match(body, /\/rechnung\//);
      assert.doesNotMatch(body, /^To: (?!pia\.debug@praxis\.test)/m);
    } finally {
      await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: false });
    }
  });

  it('gibt die PDF nach dem Code aus der Rechnungsmail frei', async () => {
    const cookie = await adminCookie();
    await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: false });
    const patient = await createPatient(cookie, 'Ruth Code', 'ruth.code@praxis.test');
    sink.messages.length = 0;
    const created = await send('/api/invoices', cookie, 'POST', invoiceBody(patient.id), base);
    const invoice = (await created.json()) as InvoiceDetail;
    const token = invoice.downloadPath.split('/').pop() ?? '';
    sink.messages.length = 0;
    const requested = await fetch(`${base}/api/download/${token}/code`, { method: 'POST' });
    assert.equal(requested.status, 200, await requested.clone().text());
    const notice = (await requested.json()) as { message: string };
    assert.match(notice.message, /r\*\*\*@praxis\.test/);
    const raw = sink.messages.join('\n');
    assert.match(raw, /ruth\.code@praxis\.test/);
    const code = raw.match(/lautet (\d{6})/)?.[1] ?? '';
    assert.equal(code.length, 6);
    const verified = await fetch(`${base}/api/download/${token}/verify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    assert.equal(verified.status, 200, await verified.clone().text());
    const downloadCookie = setCookies(verified).find((line) =>
      line.startsWith(`${DOWNLOAD_COOKIE}=`),
    );
    assert.ok(downloadCookie);
    const pdf = await fetch(`${base}/api/download/${token}/pdf`, {
      headers: { cookie: pair(downloadCookie ?? '') },
    });
    assert.equal(pdf.status, 200);
    assert.match(pdf.headers.get('content-type') ?? '', /pdf/);
    const bytes = Buffer.from(await pdf.arrayBuffer());
    assert.equal(bytes.subarray(0, 5).toString('latin1'), '%PDF-');
    const blocked = await fetch(`${base}/api/download/${token}/pdf`);
    assert.equal(blocked.status, 401);
  });

  it('setzt die Zahlungserinnerung auf gesendet', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Sina Offen', 'sina.offen@praxis.test');
    const created = await send('/api/invoices', cookie, 'POST', invoiceBody(patient.id), base);
    const invoice = (await created.json()) as InvoiceDetail;
    assert.equal(invoice.reminderStatus, 'open');
    sink.messages.length = 0;
    const reminded = await send(
      `/api/invoices/${invoice.id}/reminder`,
      cookie,
      'POST',
      undefined,
      base,
    );
    assert.equal(reminded.status, 200, await reminded.clone().text());
    const afterReminder = (await reminded.json()) as InvoiceDetail;
    assert.equal(afterReminder.reminderStatus, 'sent');
    assert.match(sink.messages.join('\n'), /Zahlungserinnerung/);
    const list = (await (
      await fetch(`${base}/api/invoices?patientId=${patient.id}`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as InvoiceListResponse;
    assert.equal(list.items[0]?.reminderStatus, 'sent');
    const paid = await send(`/api/invoices/${invoice.id}/payment`, cookie, 'PATCH', {
      status: 'paid',
    });
    assert.equal(paid.status, 200);
    const paidBody = (await paid.json()) as InvoiceDetail;
    assert.equal(paidBody.paymentStatus, 'paid');
    const detail = (await (
      await fetch(`${base}/api/patients/${patient.id}`, { headers: { cookie: pair(cookie) } })
    ).json()) as PatientDetail;
    assert.equal(detail.indicators.openInvoices, 0);
  });

  it('verwehrt dem Assistenten die Ausstellung', async () => {
    const cookie = await adminCookie();
    const roles = (await (
      await fetch(`${base}/api/roles`, { headers: { cookie: pair(cookie) } })
    ).json()) as RoleItem[];
    const assistant = roles.find((role) => role.key === 'assistent');
    assert.ok(assistant);
    const user = await send('/api/users', cookie, 'POST', {
      username: 'assistenz',
      displayName: 'Assistenz',
      email: 'assistenz@praxis.test',
      password,
      passwordRepeat: password,
      roleId: assistant?.id,
    });
    assert.equal(user.status, 201, await user.clone().text());
    const login = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'assistenz', password }),
    });
    const assistantCookie = setCookies(login).find((line) => line.startsWith(`${SESSION_COOKIE}=`));
    assert.ok(assistantCookie);
    const patient = await createPatient(cookie, 'Tom Assistent', 'tom.assistent@praxis.test');
    const rejected = await send(
      '/api/invoices',
      assistantCookie ?? '',
      'POST',
      invoiceBody(patient.id),
      base,
    );
    assert.equal(rejected.status, 403);
  });
});

function invoiceBody(
  patientId: number,
  lines: Array<Record<string, unknown>> = [
    {
      text: 'Heilbehandlung',
      quantity: '1',
      unit: 'Stück',
      unitPrice: '80.00',
      vat: false,
      sessionNoteId: null,
    },
  ],
) {
  return {
    practice,
    patientId,
    title: 'Behandlung Dezember',
    lines,
  };
}

function provisionDatabase(): void {
  const sql = [
    "CREATE USER IF NOT EXISTS 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    "ALTER USER 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    'DROP DATABASE IF EXISTS hp_invoice_test',
    'CREATE DATABASE hp_invoice_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci',
    "GRANT ALL PRIVILEGES ON hp_invoice_test.* TO 'hp'@'127.0.0.1'",
    'FLUSH PRIVILEGES',
  ].join('; ');
  execFileSync('sudo', ['mysql', '--socket=/var/run/mysqld/mysqld.sock', '-e', sql], {
    stdio: 'inherit',
  });
}

async function createPatient(cookie: string, name: string, email: string): Promise<PatientRecord> {
  const response = await send('/api/patients', cookie, 'POST', {
    name,
    salutation: 'Frau',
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
  const login = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password }),
  });
  assert.equal(login.status, 200);
  const cookie = setCookies(login).find((line) => line.startsWith(`${SESSION_COOKIE}=`));
  assert.ok(cookie);
  return cookie ?? '';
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

function setCookies(response: Response): string[] {
  return typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
}

function pair(setCookie: string): string {
  return setCookie.split(';')[0] ?? '';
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
