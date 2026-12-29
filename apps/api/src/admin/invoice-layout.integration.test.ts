import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import {
  DEFAULT_INVOICE_LAYOUT,
  type InvoiceDetail,
  type InvoiceLayoutView,
  type PatientDetail,
} from '@hp/shared';
import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { SESSION_COOKIE } from '../auth/session.middleware';
import { loadConfig } from '../config/load-config';
import { createApplication } from '../create-application';
import { pdfPlainText } from '../documents/document-pdf';
import { databaseUrl } from '../prisma/database-url';
import { prepareDatabase } from '../prisma/prepare-database';

const password = 'korr3ktes-passwort';
const dbPassword = 'hp-local-dev';
const originals = {
  config: process.env.HP_CONFIG_PATH,
  web: process.env.HP_WEB_ROOT,
  tz: process.env.TZ,
};

const letterhead = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm"><rect width="210mm" height="18mm" fill="#c41e3a"/></svg>',
);

let app: INestApplication;
let base: string;
let scratch: string;
let prisma: PrismaClient;

before(async () => {
  provisionDatabase();
  scratch = mkdtempSync(join(tmpdir(), 'hp-layout-'));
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
  database: hp_layout_test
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
  process.env.TZ = 'Europe/Berlin';
  delete process.env.HP_WEB_ROOT;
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
  if (scratch) rmSync(scratch, { recursive: true, force: true });
  restore('HP_CONFIG_PATH', originals.config);
  restore('HP_WEB_ROOT', originals.web);
  restore('TZ', originals.tz);
});

describe('Rechnungslayout', () => {
  it('speichert Briefbogen und Maße und verwendet sie auf der nächsten Rechnung', async () => {
    const cookie = await adminCookie();
    await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: true });
    const initial = (await (
      await fetch(`${base}/api/admin/invoice-layout`, { headers: { cookie: pair(cookie) } })
    ).json()) as InvoiceLayoutView;
    assert.equal(initial.layout.addressYMm, DEFAULT_INVOICE_LAYOUT.addressYMm);
    assert.equal(initial.layout.metaRightMm, DEFAULT_INVOICE_LAYOUT.metaRightMm);
    assert.equal(initial.letterheadFirst, null);

    const invalid = await upload(
      '/api/admin/invoice-layout/letterhead/first',
      cookie,
      Buffer.from('kein bogen'),
      'bogen.txt',
    );
    assert.equal(invalid.status, 422);
    assert.match(((await invalid.json()) as { message: string }).message, /SVG oder PDF/);

    const uploaded = await upload(
      '/api/admin/invoice-layout/letterhead/first',
      cookie,
      letterhead,
      'bogen.svg',
    );
    assert.equal(uploaded.status, 201, await uploaded.clone().text());
    const afterUpload = (await uploaded.json()) as InvoiceLayoutView;
    assert.equal(afterUpload.letterheadFirst, 'svg');
    assert.equal(
      readFileSync(join(scratch, 'data', 'letterheads', 'letterhead-first.svg')).equals(letterhead),
      true,
    );

    const preview = await fetch(`${base}/api/admin/invoice-layout/letterhead/first`, {
      headers: { cookie: pair(cookie) },
    });
    assert.equal(preview.status, 200);
    assert.equal(Buffer.from(await preview.arrayBuffer()).equals(letterhead), true);

    const moved = await send('/api/admin/invoice-layout', cookie, 'PUT', {
      ...DEFAULT_INVOICE_LAYOUT,
      addressYMm: 90,
      metaXMm: 125,
    });
    assert.equal(moved.status, 200, await moved.clone().text());
    const movedLayout = ((await moved.json()) as InvoiceLayoutView).layout;
    assert.equal(movedLayout.addressYMm, 90);
    assert.equal(movedLayout.metaRightMm, DEFAULT_INVOICE_LAYOUT.metaRightMm);

    const rejected = await send('/api/admin/invoice-layout', cookie, 'PUT', {
      ...DEFAULT_INVOICE_LAYOUT,
      addressYMm: 240,
    });
    assert.equal(rejected.status, 422);

    const patient = await createPatient(cookie);
    const created = await send('/api/invoices', cookie, 'POST', {
      practice: {
        name: 'Praxis Nord',
        street: 'Waldweg 1',
        postalCode: '10115',
        city: 'Berlin',
        email: 'praxis@praxis.test',
        phone: '',
      },
      patientId: patient.id,
      title: 'Behandlung Dezember',
      lines: [
        {
          text: 'Heilbehandlung',
          quantity: '1',
          unit: 'Stück',
          unitPrice: '80.00',
          vat: false,
          sessionNoteId: null,
        },
      ],
    });
    assert.equal(created.status, 201, await created.clone().text());
    const invoice = (await created.json()) as InvoiceDetail;
    const year = invoice.issuedOn.slice(0, 4);
    const pdf = readIssuedPdf(year, invoice.number);
    assert.equal(pdf.subarray(0, 5).toString('latin1'), '%PDF-');
    assert.match(pdfPlainText(pdf), /Mara Feld/);
    const stored = await prisma.invoiceLayout.findUnique({ where: { singleton: 1 } });
    assert.equal(Number(stored?.addressYMm), 90);
  });
});

function provisionDatabase(): void {
  const sql = [
    "CREATE USER IF NOT EXISTS 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    "ALTER USER 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    'DROP DATABASE IF EXISTS hp_layout_test',
    'CREATE DATABASE hp_layout_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci',
    "GRANT ALL PRIVILEGES ON hp_layout_test.* TO 'hp'@'127.0.0.1'",
    'FLUSH PRIVILEGES',
  ].join('; ');
  execFileSync('sudo', ['mysql', '--socket=/var/run/mysqld/mysqld.sock', '-e', sql], {
    stdio: 'inherit',
  });
}

async function adminCookie(): Promise<string> {
  const response = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password }),
  });
  assert.equal(response.status, 200, await response.clone().text());
  const cookie = setCookies(response).find((line) => line.startsWith(`${SESSION_COOKIE}=`));
  assert.ok(cookie);
  return cookie;
}

async function createPatient(cookie: string): Promise<PatientDetail> {
  const response = await send('/api/patients', cookie, 'POST', {
    name: 'Mara Feld',
    salutation: 'Frau',
    street: 'Lindenweg',
    houseNumber: '4',
    postalCode: '10115',
    city: 'Berlin',
    email: 'mara.feld@praxis.test',
    phone: '',
    birthDate: '1990-04-12',
    gender: 'weiblich',
    notes: '',
  });
  assert.equal(response.status, 201, await response.clone().text());
  return (await response.json()) as PatientDetail;
}

async function send(
  path: string,
  cookie: string,
  method: string,
  body: unknown,
): Promise<Response> {
  return fetch(`${base}${path}`, {
    method,
    headers: { cookie: pair(cookie), 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function upload(
  path: string,
  cookie: string,
  bytes: Buffer,
  filename: string,
): Promise<Response> {
  const body = new FormData();
  body.set('file', new Blob([bytes]), filename);
  return fetch(`${base}${path}`, {
    method: 'POST',
    headers: { cookie: pair(cookie) },
    body,
  });
}

function readIssuedPdf(year: string, number: string): Buffer {
  const debugDir = join(scratch, 'invoices', '_debug', year);
  const liveDir = join(scratch, 'invoices', year);
  const dirs = [debugDir, liveDir];
  for (const dir of dirs) {
    try {
      const names = readdirSync(dir);
      if (names.includes(`${number}.pdf`)) return readFileSync(join(dir, `${number}.pdf`));
    } catch {
      // Der Ordner entsteht erst mit der ersten Rechnung.
    }
  }
  throw new Error('Die Rechnungs-PDF liegt nicht vor.');
}

function setCookies(response: Response): string[] {
  return typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
}

function pair(setCookie: string): string {
  return setCookie.split(';')[0] ?? '';
}

function restore(name: 'HP_CONFIG_PATH' | 'HP_WEB_ROOT' | 'TZ', value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name];
    return;
  }
  process.env[name] = value;
}
