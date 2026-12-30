import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import {
  mmToPt,
  type DocumentLetterheadView,
  type InvoiceLayoutView,
  type PatientDetail,
  type PatientDocumentItem,
} from '@hp/shared';
import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PDFDocument } from 'pdf-lib';
import { SESSION_COOKIE } from '../auth/session.middleware';
import { loadConfig } from '../config/load-config';
import { createApplication } from '../create-application';
import { pdfPlainText } from '../documents/document-pdf';
import { pdfTexts } from '../markdown/pdf-texts.test-helper';
import { databaseUrl } from '../prisma/database-url';
import { prepareDatabase } from '../prisma/prepare-database';
import { samplePdf, underlayMarks, unwrapUnderlay } from './letterhead-pdf.test-helper';

const password = 'korr3ktes-passwort';
const dbPassword = 'hp-local-dev';
const originals = {
  config: process.env.HP_CONFIG_PATH,
  web: process.env.HP_WEB_ROOT,
  tz: process.env.TZ,
};

const letterPaper = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm"><rect width="210mm" height="18mm" fill="#c41e3a"/></svg>',
);
const prescriptionPaper = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="148mm" height="210mm"><rect width="148mm" height="14mm" fill="#1e4ac4"/></svg>',
);

let app: INestApplication;
let base: string;
let scratch: string;
let prisma: PrismaClient;

before(async () => {
  provisionDatabase();
  scratch = mkdtempSync(join(tmpdir(), 'hp-paper-'));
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
  database: hp_letterhead_test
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
  await prisma.practice.updateMany({
    data: {
      name: 'Lindenpraxis',
      street: 'Waldweg 1',
      postalCode: '70173',
      city: 'Stuttgart',
    },
  });
});

after(async () => {
  await prisma?.$disconnect().catch(() => undefined);
  await app?.close();
  if (scratch) rmSync(scratch, { recursive: true, force: true });
  restore('HP_CONFIG_PATH', originals.config);
  restore('HP_WEB_ROOT', originals.web);
  restore('TZ', originals.tz);
});

describe('Briefpapier der Dokumente', { concurrency: 1 }, () => {
  it('verwendet hinterlegtes Briefpapier, Format und Standardlayout', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie);
    const letterTemplate = await createTemplate(
      cookie,
      'letter',
      'Hinweis',
      'Guten Tag {{patient.name}}.',
    );
    const prescriptionTemplate = await createTemplate(
      cookie,
      'prescription',
      'Rezeptur',
      'Rezept für {{patient.name}}.',
    );

    const initial = (await (
      await fetch(`${base}/api/admin/document-letterheads`, { headers: { cookie: pair(cookie) } })
    ).json()) as DocumentLetterheadView;
    const letterKind = initial.kinds.find((entry) => entry.kind === 'letter');
    const prescriptionKind = initial.kinds.find((entry) => entry.kind === 'prescription');
    assert.equal(letterKind?.pageSize, 'a4');
    assert.equal(prescriptionKind?.pageSize, 'a5');
    assert.equal(letterKind?.letterheadFirst, null);
    assert.equal(typeof letterKind?.contentTopFirstMm, 'number');
    assert.equal(typeof letterKind?.marginLeftMm, 'number');

    const plainLetter = await generateLetter(cookie, patient.id, letterTemplate, 'Ohne Papier');
    const plainPdf = await readPdf(cookie, patient.id, plainLetter.id);
    assert.match(pdfPlainText(plainPdf), /Lindenpraxis/);
    await assertBox(plainPdf, 210, 297);

    const invalid = await upload(
      '/api/admin/document-letterheads/letter/first',
      cookie,
      Buffer.from('kein papier'),
      'papier.txt',
    );
    assert.equal(invalid.status, 422);
    assert.match(((await invalid.json()) as { message: string }).message, /SVG oder PDF/);

    const uploaded = await upload(
      '/api/admin/document-letterheads/letter/first',
      cookie,
      letterPaper,
      'brief.svg',
    );
    assert.equal(uploaded.status, 201, await uploaded.clone().text());
    assert.equal(
      ((await uploaded.json()) as DocumentLetterheadView).kinds.find(
        (entry) => entry.kind === 'letter',
      )?.letterheadFirst,
      'svg',
    );
    assert.equal(
      readFileSync(join(scratch, 'data', 'document-letterheads', 'letter-first.svg')).equals(
        letterPaper,
      ),
      true,
    );

    const formatted = await send('/api/admin/document-letterheads/letter', cookie, 'PUT', {
      pageSize: 'a4',
    });
    assert.equal(formatted.status, 200, await formatted.clone().text());

    const spaced = await send('/api/admin/document-letterheads/letter', cookie, 'PUT', {
      pageSize: 'a4',
      contentTopFirstMm: 105,
      contentTopFollowMm: 40,
      bottomGapFirstMm: 22,
      bottomGapFollowMm: 20,
      pageNumberYMm: 279,
      marginLeftMm: 18,
      marginRightMm: 18,
    });
    assert.equal(spaced.status, 200, await spaced.clone().text());
    const spacedLetter = ((await spaced.json()) as DocumentLetterheadView).kinds.find(
      (entry) => entry.kind === 'letter',
    );
    assert.equal(spacedLetter?.contentTopFirstMm, 105);
    assert.equal(spacedLetter?.marginLeftMm, 18);

    const paperLetter = await generateLetter(cookie, patient.id, letterTemplate, 'Mit Papier');
    const paperPdf = await readPdf(cookie, patient.id, paperLetter.id);
    await assertBox(paperPdf, 210, 297);
    assert.equal(pdfPlainText(paperPdf).includes('Lindenpraxis'), false);
    assert.match(pdfPlainText(paperPdf), /Mara Feld/);
    assert.equal(paperPdf.equals(plainPdf), false);

    const rxUpload = await upload(
      '/api/admin/document-letterheads/prescription/first',
      cookie,
      prescriptionPaper,
      'rezept.svg',
    );
    assert.equal(rxUpload.status, 201, await rxUpload.clone().text());

    const letterAgain = await generateLetter(cookie, patient.id, letterTemplate, 'Weiter Brief');
    const letterAgainPdf = await readPdf(cookie, patient.id, letterAgain.id);
    await assertBox(letterAgainPdf, 210, 297);
    assert.equal(pdfPlainText(letterAgainPdf).includes('Lindenpraxis'), false);

    const prescription = await send(`/api/patients/${patient.id}/prescriptions`, cookie, 'POST', {
      templateId: prescriptionTemplate,
      title: 'Rezept Mara',
      text: '',
    });
    assert.equal(prescription.status, 201, await prescription.clone().text());
    const rx = (await prescription.json()) as PatientDocumentItem;
    const rxPdf = await readPdf(cookie, patient.id, rx.id);
    await assertBox(rxPdf, 148, 210);
    assert.equal(pdfPlainText(rxPdf).includes('Lindenpraxis'), false);

    const a5 = await send('/api/admin/document-letterheads/letter', cookie, 'PUT', {
      pageSize: 'a5',
    });
    assert.equal(a5.status, 200, await a5.clone().text());
    const a5Letter = await generateLetter(cookie, patient.id, letterTemplate, 'A5 Brief');
    await assertBox(await readPdf(cookie, patient.id, a5Letter.id), 148, 210);

    const follow = await upload(
      '/api/admin/document-letterheads/letter/follow',
      cookie,
      letterPaper,
      'folge.svg',
    );
    assert.equal(follow.status, 201, await follow.clone().text());
  });

  it('speichert Bausteine und nutzt sie in Vorschau und PDF', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Lena Berg');
    const path = '/api/admin/document-letterheads/certificate';
    const template = await createTemplate(cookie, 'certificate', 'Bescheinigung', 'Text.');
    const old = await generateLetter(cookie, patient.id, template, 'Alt');
    const oldPdf = await readPdf(cookie, patient.id, old.id);

    await prisma.documentLetterhead.update({
      where: { kind: 'certificate' },
      data: { recipientBlock: null, contentTopFirstMm: 48, marginLeftMm: 21, measuresSaved: true },
    });
    const converted = await readKind(cookie, 'certificate');
    assert.equal(converted.contentTopFirstMm, 100);
    assert.equal(converted.marginLeftMm, 21);
    assert.equal(converted.recipientBlock, 'address');

    const invalid = await send(path, cookie, 'PUT', { pageSize: 'a4', contentTopFirstMm: 60 });
    assert.equal(invalid.status, 422);
    assert.match(
      ((await invalid.json()) as { message: string }).message,
      /überdeckt das Adressfeld/,
    );

    const saved = await send(path, cookie, 'PUT', {
      pageSize: 'a4',
      recipientBlock: 'patient',
      patientXMm: 33,
      patientYMm: 61,
      kindEnabled: true,
      pageNumberMode: 'always',
    });
    assert.equal(saved.status, 200, await saved.clone().text());
    const stored = await readKind(cookie, 'certificate');
    assert.equal(stored.patientXMm, 33);
    assert.equal(stored.kindEnabled, true);
    assert.equal(stored.pageNumberMode, 'always');

    const created = await generateLetter(cookie, patient.id, template, 'Neu');
    const pdf = pdfTexts(await readPdf(cookie, patient.id, created.id));
    const name = pdf.find((entry) => entry.text === 'Lena Berg');
    assert.ok(name && Math.abs(name.x - mmToPt(33)) < 0.5);
    for (const text of ['geb. 12.04.1990', 'Attest', 'Seite 1 von 1']) {
      assert.ok(
        pdf.some((entry) => entry.text === text),
        text,
      );
    }
    const preview = await send(
      `/api/patients/${patient.id}/documents/from-template/preview`,
      cookie,
      'POST',
      { templateId: template, title: 'Neu', text: '' },
    );
    const shown = pdfTexts(Buffer.from(await preview.arrayBuffer()));
    assert.deepEqual(
      shown.filter((entry) => entry.text !== 'VORSCHAU'),
      pdf,
    );
    assert.equal((await readPdf(cookie, patient.id, old.id)).equals(oldPdf), true);
  });

  it('teilt mehrseitige PDFs für Dokumente und Rechnungen auf', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Tom Weiß');
    const body = Array.from({ length: 60 }, (_, index) => `Zeile ${index}`).join('\n');
    const template = await createTemplate(cookie, 'consent', 'Lang', body);
    const pages = async (file: string) =>
      (await PDFDocument.load(readFileSync(join(scratch, 'data', file)))).getPageCount();
    const two = await samplePdf(2);

    const both = await upload(
      '/api/admin/document-letterheads/consent/first',
      cookie,
      two,
      'a.pdf',
      'both',
    );
    assert.equal(both.status, 201, await both.clone().text());
    assert.equal(await pages('document-letterheads/consent-first.pdf'), 1);
    assert.equal(await pages('document-letterheads/consent-follow.pdf'), 1);
    const created = await generateLetter(cookie, patient.id, template, 'Lang');
    const marks = await underlayMarks(await readPdf(cookie, patient.id, created.id));
    assert.ok(marks.length > 1);
    assert.deepEqual(marks[0], [1]);
    assert.deepEqual(marks[1], [2]);

    const only = await upload(
      '/api/admin/document-letterheads/consent/follow',
      cookie,
      two,
      'a.pdf',
      'first',
    );
    assert.equal(only.status, 201);
    const again = await generateLetter(cookie, patient.id, template, 'Lang');
    assert.deepEqual((await underlayMarks(await readPdf(cookie, patient.id, again.id)))[1], [1]);

    const invoice = await upload(
      '/api/admin/invoice-layout/letterhead/follow',
      cookie,
      two,
      'a.pdf',
      'both',
    );
    assert.equal(invoice.status, 201, await invoice.clone().text());
    assert.equal(await pages('letterheads/letterhead-first.pdf'), 1);
    assert.equal(await pages('letterheads/letterhead-follow.pdf'), 1);

    const locked = await upload(
      '/api/admin/invoice-layout/letterhead/first',
      cookie,
      await samplePdf(1, true),
      'b.pdf',
    );
    assert.equal(locked.status, 422);
    assert.match(((await locked.json()) as { message: string }).message, /verschlüsselt/);
  });

  it('passt nur ungespeicherte Voreinstellungen an übernommenes Briefpapier an', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Ida Kern');
    const body = Array.from({ length: 50 }, (_, index) => `Zeile ${index}`).join('\n');
    const template = await createTemplate(cookie, 'certificate', 'Langes Attest', body);
    const path = '/api/admin/document-letterheads/certificate';
    await prisma.documentLetterhead.delete({ where: { kind: 'certificate' } });
    const followTop = async (pdf: Buffer) =>
      Math.min(
        ...pdfTexts(await unwrapUnderlay(pdf))
          .filter((entry) => entry.page === 1 && entry.text.startsWith('Zeile'))
          .map((entry) => mmToPt(297) - entry.y - entry.size * 0.718),
      );

    assert.equal((await upload(`${path}/first`, cookie, letterPaper, 'a.svg')).status, 201);
    const preview = await send(
      `/api/patients/${patient.id}/documents/from-template/preview`,
      cookie,
      'POST',
      { templateId: template, title: 'Lang', text: '' },
    );
    assert.ok(
      Math.abs((await followTop(Buffer.from(await preview.arrayBuffer()))) - mmToPt(100)) < 0.5,
    );
    assert.equal((await readKind(cookie, 'certificate')).contentTopFollowMm, 100);
    const created = await generateLetter(cookie, patient.id, template, 'Lang');
    const pdf = await readPdf(cookie, patient.id, created.id);
    assert.ok(Math.abs((await followTop(pdf)) - mmToPt(100)) < 0.5);

    assert.equal((await upload(`${path}/follow`, cookie, letterPaper, 'b.svg')).status, 201);
    assert.equal((await readKind(cookie, 'certificate')).contentTopFollowMm, 36);
    assert.equal((await send(`${path}/follow`, cookie, 'DELETE', {})).status, 200);
    assert.equal((await readKind(cookie, 'certificate')).contentTopFollowMm, 100);

    const saved = await send(path, cookie, 'PUT', { pageSize: 'a4', contentTopFollowMm: 40 });
    assert.equal(saved.status, 200, await saved.clone().text());
    assert.equal((await upload(`${path}/first`, cookie, letterPaper, 'c.svg')).status, 201);
    assert.equal((await readKind(cookie, 'certificate')).contentTopFollowMm, 40);
    assert.equal((await readPdf(cookie, patient.id, created.id)).equals(pdf), true);

    const invoice = '/api/admin/invoice-layout';
    const readInvoice = async () =>
      (
        (await (
          await fetch(`${base}${invoice}`, { headers: { cookie: pair(cookie) } })
        ).json()) as InvoiceLayoutView
      ).layout;
    assert.equal((await readInvoice()).contentTopFollowMm, 28);
    assert.equal((await send(`${invoice}/letterhead/follow`, cookie, 'DELETE', {})).status, 200);
    const preset = await readInvoice();
    assert.equal(preset.contentTopFollowMm, 100);
    const kept = await send(invoice, cookie, 'PUT', { ...preset, contentTopFollowMm: 30 });
    assert.equal(kept.status, 200, await kept.clone().text());
    assert.equal((await readInvoice()).contentTopFollowMm, 30);
  });
});

function provisionDatabase(): void {
  const sql = [
    "CREATE USER IF NOT EXISTS 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    "ALTER USER 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    'DROP DATABASE IF EXISTS hp_letterhead_test',
    'CREATE DATABASE hp_letterhead_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci',
    "GRANT ALL PRIVILEGES ON hp_letterhead_test.* TO 'hp'@'127.0.0.1'",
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

async function readKind(cookie: string, kind: string) {
  const response = await fetch(`${base}/api/admin/document-letterheads`, {
    headers: { cookie: pair(cookie) },
  });
  const found = ((await response.json()) as DocumentLetterheadView).kinds.find(
    (entry) => entry.kind === kind,
  );
  assert.ok(found);
  return found;
}

async function createPatient(cookie: string, name = 'Mara Feld'): Promise<PatientDetail> {
  const response = await send('/api/patients', cookie, 'POST', {
    name,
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

async function createTemplate(
  cookie: string,
  kind: string,
  name: string,
  body: string,
): Promise<number> {
  const response = await send('/api/admin/document-templates', cookie, 'POST', {
    kind,
    name,
    body,
  });
  assert.equal(response.status, 201, await response.clone().text());
  return ((await response.json()) as { id: number }).id;
}

async function generateLetter(
  cookie: string,
  patientId: number,
  templateId: number,
  title: string,
): Promise<PatientDocumentItem> {
  const response = await send(
    `/api/patients/${patientId}/documents/from-template`,
    cookie,
    'POST',
    {
      templateId,
      title,
      text: '',
    },
  );
  assert.equal(response.status, 201, await response.clone().text());
  return (await response.json()) as PatientDocumentItem;
}

async function readPdf(cookie: string, patientId: number, id: number): Promise<Buffer> {
  const response = await fetch(`${base}/api/patients/${patientId}/documents/${id}/file`, {
    headers: { cookie: pair(cookie) },
  });
  assert.equal(response.status, 200);
  return Buffer.from(await response.arrayBuffer());
}

async function assertBox(pdf: Buffer, widthMm: number, heightMm: number): Promise<void> {
  const document = await PDFDocument.load(pdf);
  const page = document.getPage(0);
  assert.ok(Math.abs(page.getWidth() - mmToPt(widthMm)) < 1);
  assert.ok(Math.abs(page.getHeight() - mmToPt(heightMm)) < 1);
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
  pages?: string,
): Promise<Response> {
  const body = new FormData();
  if (pages) body.set('pages', pages);
  body.set('file', new Blob([bytes]), filename);
  return fetch(`${base}${path}`, {
    method: 'POST',
    headers: { cookie: pair(cookie) },
    body,
  });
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
