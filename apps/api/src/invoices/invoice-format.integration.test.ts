import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import {
  DEFAULT_INVOICE_LAYOUT,
  defaultLayoutFor,
  mmToPt,
  type InvoiceDetail,
  type InvoiceLayoutView,
  type InvoiceSettings,
  type PatientDetail,
  type PatientDocumentItem,
} from '@hp/shared';
import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { SESSION_COOKIE } from '../auth/session.middleware';
import { loadConfig } from '../config/load-config';
import { createApplication } from '../create-application';
import { databaseUrl } from '../prisma/database-url';
import { prepareDatabase } from '../prisma/prepare-database';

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

before(async () => {
  provisionDatabase();
  scratch = mkdtempSync(join(tmpdir(), 'hp-format-'));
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
  database: hp_format_test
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

describe('Format, Nummernkreis und Schriften', { concurrency: 1 }, () => {
  it('stellt A5 aus, folgt dem Nummernkreis und verwendet die hochgeladene Schrift', async () => {
    const cookie = await adminCookie();
    await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: true });
    const patient = await createPatient(cookie);

    const invalid = await upload(
      '/api/admin/invoice-layout/fonts',
      cookie,
      Buffer.from('keine schrift'),
      'schrift.txt',
    );
    assert.equal(invalid.status, 422);
    assert.match(
      ((await invalid.json()) as { message: string }).message,
      /TrueType- oder OpenType-Schrift/,
    );

    const layoutSave = await send(
      '/api/admin/invoice-layout',
      cookie,
      'PUT',
      defaultLayoutFor('a5'),
    );
    assert.equal(layoutSave.status, 200, await layoutSave.clone().text());
    assert.equal(((await layoutSave.json()) as InvoiceLayoutView).layout.pageSize, 'a5');

    const first = await issue(cookie, patient.id, 'A5 Rechnung');
    const firstPdf = readIssuedPdf(first.issuedOn.slice(0, 4), first.number);
    const box = mediaBox(firstPdf);
    assert.ok(box);
    assert.ok(Math.abs(box.width - mmToPt(148)) < 1);
    assert.ok(Math.abs(box.height - mmToPt(210)) < 1);

    const current = (await (
      await fetch(`${base}/api/admin/invoice-settings`, { headers: { cookie: pair(cookie) } })
    ).json()) as InvoiceSettings;
    const numbered = await send('/api/admin/invoice-settings', cookie, 'PUT', {
      ...current,
      numberPattern: 'R{jahr}-{nummer:3}',
      numberStart: 100,
    });
    assert.equal(numbered.status, 200, await numbered.clone().text());
    const second = await issue(cookie, patient.id, 'Neue Nummer');
    assert.equal(second.number, `R${second.issuedOn.slice(0, 4)}-100`);

    const uploaded = await upload(
      '/api/admin/invoice-layout/fonts',
      cookie,
      readFileSync('/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf'),
      'LiberationSans-Regular.ttf',
    );
    assert.equal(uploaded.status, 201, await uploaded.clone().text());
    const afterFont = (await uploaded.json()) as InvoiceLayoutView;
    const family = afterFont.fonts.find((font) => font.family === 'Liberation Sans');
    assert.ok(family);
    const selected = await send('/api/admin/invoice-layout/font', cookie, 'PUT', {
      fontId: family.id,
    });
    assert.equal(selected.status, 200, await selected.clone().text());

    await send('/api/admin/invoice-layout', cookie, 'PUT', {
      ...DEFAULT_INVOICE_LAYOUT,
      pageSize: 'a4',
    });
    const third = await issue(cookie, patient.id, 'Mit Schrift');
    const thirdPdf = readIssuedPdf(third.issuedOn.slice(0, 4), third.number);
    assert.match(thirdPdf.toString('latin1'), /LiberationSans/);

    const template = await send('/api/admin/document-templates', cookie, 'POST', {
      kind: 'letter',
      name: 'Hinweis',
      body: 'Guten Tag {{patient.name}}.',
    });
    assert.equal(template.status, 201, await template.clone().text());
    const templateId = ((await template.json()) as { id: number }).id;
    const letter = await send(
      `/api/patients/${patient.id}/documents/from-template`,
      cookie,
      'POST',
      {
        templateId,
        title: 'Hinweisbrief',
        text: '',
      },
    );
    assert.equal(letter.status, 201, await letter.clone().text());
    const document = (await letter.json()) as PatientDocumentItem;
    const letterPdf = await fetch(
      `${base}/api/patients/${patient.id}/documents/${document.id}/file`,
      {
        headers: { cookie: pair(cookie) },
      },
    );
    assert.equal(letterPdf.status, 200);
    assert.match(Buffer.from(await letterPdf.arrayBuffer()).toString('latin1'), /LiberationSans/);
  });
});

function provisionDatabase(): void {
  const sql = [
    "CREATE USER IF NOT EXISTS 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    "ALTER USER 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    'DROP DATABASE IF EXISTS hp_format_test',
    'CREATE DATABASE hp_format_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci',
    "GRANT ALL PRIVILEGES ON hp_format_test.* TO 'hp'@'127.0.0.1'",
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

async function issue(cookie: string, patientId: number, title: string): Promise<InvoiceDetail> {
  const created = await send('/api/invoices', cookie, 'POST', {
    practice: {
      name: 'Praxis Nord',
      street: 'Waldweg 1',
      postalCode: '10115',
      city: 'Berlin',
      email: 'praxis@praxis.test',
      phone: '',
    },
    patientId,
    title,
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
  return (await created.json()) as InvoiceDetail;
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
  const dirs = [join(scratch, 'invoices', '_debug', year), join(scratch, 'invoices', year)];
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

function mediaBox(pdf: Buffer): { width: number; height: number } | null {
  const match = pdf
    .toString('latin1')
    .match(/\/MediaBox\s*\[\s*0\s+0\s+([0-9.]+)\s+([0-9.]+)\s*\]/);
  if (!match) return null;
  return { width: Number(match[1]), height: Number(match[2]) };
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
