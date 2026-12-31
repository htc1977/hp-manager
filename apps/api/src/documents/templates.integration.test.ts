import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import type {
  DocumentTemplateDetail,
  DocumentTextPreview,
  EditorConfig,
  PatientDocumentItem,
  PatientRecord,
  RoleItem,
} from '@hp/shared';
import { PrismaClient } from '@prisma/client';
import type { INestApplication } from '@nestjs/common';
import { PORTAL_SESSION_COOKIE, SESSION_COOKIE } from '../auth/session.middleware';
import { loadConfig } from '../config/load-config';
import { createApplication } from '../create-application';
import { pdfTexts } from '../markdown/pdf-texts.test-helper';
import { pdfPlainText } from './document-pdf';
import { MAIL_DEBUG_DIR } from '../mail/smtp-mailer';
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
  scratch = mkdtempSync(join(tmpdir(), 'hp-templates-'));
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
  database: hp_document_template_test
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
  const cookie = await adminCookie();
  mkdirSync(MAIL_DEBUG_DIR, { recursive: true });
  const debug = await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: true });
  assert.equal(debug.status, 200);
});

after(async () => {
  await prisma?.$disconnect().catch(() => undefined);
  await app?.close();
  restore('HP_CONFIG_PATH', originals.config);
  restore('HP_WEB_ROOT', originals.web);
  restore('TZ', originals.tz);
  if (scratch) rmSync(scratch, { recursive: true, force: true });
});

describe('Vorlagen, Dokumente und Rezepte', { concurrency: 1 }, () => {
  it('erzeugt aus einer Briefvorlage ein zugeordnetes PDF und protokolliert es', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Mira Holz', 'mira.brief@praxis.test');
    const created = await send('/api/admin/document-templates', cookie, 'POST', {
      kind: 'letter',
      name: 'Befund',
      body: 'Guten Tag {{patient.name}}.\nALTTEXT-ALPHA',
    });
    assert.equal(created.status, 201, await created.clone().text());
    const template = (await created.json()) as { id: number; active: boolean };
    assert.equal(template.active, true);
    const audits = await prisma.auditEvent.count({
      where: { entityType: 'document_template', entityId: String(template.id) },
    });
    assert.equal(audits, 1);

    const same = await send(`/api/admin/document-templates/${template.id}`, cookie, 'PATCH', {
      name: 'Befund',
      body: 'Guten Tag {{patient.name}}.\nALTTEXT-ALPHA',
    });
    assert.equal(same.status, 200);
    assert.equal(
      await prisma.auditEvent.count({
        where: { entityType: 'document_template', entityId: String(template.id) },
      }),
      1,
    );

    const duplicate = await send('/api/admin/document-templates', cookie, 'POST', {
      kind: 'letter',
      name: 'befund',
      body: 'Zweite',
    });
    assert.equal(duplicate.status, 422);
    const otherKind = await send('/api/admin/document-templates', cookie, 'POST', {
      kind: 'certificate',
      name: 'Befund',
      body: 'Attest für {{patient.name}}.',
    });
    assert.equal(otherKind.status, 201);

    const generated = await send(
      `/api/patients/${patient.id}/documents/from-template`,
      cookie,
      'POST',
      { templateId: template.id, title: 'Befund Mira', text: '' },
    );
    assert.equal(generated.status, 201, await generated.clone().text());
    const document = (await generated.json()) as PatientDocumentItem;
    assert.equal(document.kind, 'letter');
    assert.equal(document.origin, 'generated');
    assert.equal(document.templateName, 'Befund');
    assert.equal(document.released, false);
    const shared = await send(
      `/api/patients/${patient.id}/documents/from-template`,
      cookie,
      'POST',
      { templateId: template.id, title: 'Freigabe Mira', text: '', released: true },
    );
    assert.equal(shared.status, 201, await shared.clone().text());
    assert.equal(((await shared.json()) as PatientDocumentItem).released, true);
    const stored = await prisma.patientDocument.findUniqueOrThrow({ where: { id: document.id } });
    assert.match(stored.renderedBody ?? '', /Mira Holz/);
    assert.match(stored.renderedBody ?? '', /ALTTEXT-ALPHA/);
    assert.equal(
      await prisma.auditEvent.count({
        where: { entityType: 'patient_document', entityId: String(document.id) },
      }),
      1,
    );

    const listed = (await (
      await fetch(`${base}/api/patients/${patient.id}/documents`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as PatientDocumentItem[];
    assert.equal(
      listed.some((item) => item.id === document.id),
      true,
    );
    const pdf = await fetch(`${base}/api/patients/${patient.id}/documents/${document.id}/file`, {
      headers: { cookie: pair(cookie) },
    });
    assert.equal(pdf.status, 200);
    const bytes = Buffer.from(await pdf.arrayBuffer());
    assert.equal(bytes.subarray(0, 5).toString('latin1'), '%PDF-');
    const text = pdfPlainText(bytes);
    assert.match(text, /Mira Holz/);
    assert.match(text, /ALTTEXT-ALPHA/);
    assert.match(text, /Lindenpraxis/);
  });

  it('behält alte Dokumente, wenn die Vorlage sich ändert', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Tilo Reh', 'tilo.vorlage@praxis.test');
    const template = await createTemplate(cookie, 'letter', 'Verlauf', 'Stand ALTTEXT-ALPHA.');
    const first = await generate(cookie, patient.id, template.id, 'Verlauf alt');
    const updated = await send(`/api/admin/document-templates/${template.id}`, cookie, 'PATCH', {
      name: 'Verlauf',
      body: 'Stand NEUTEXT-BETA für {{patient.name}}.',
    });
    assert.equal(updated.status, 200);
    const second = await generate(cookie, patient.id, template.id, 'Verlauf neu');
    const oldRow = await prisma.patientDocument.findUniqueOrThrow({ where: { id: first.id } });
    const newRow = await prisma.patientDocument.findUniqueOrThrow({ where: { id: second.id } });
    assert.match(oldRow.renderedBody ?? '', /ALTTEXT-ALPHA/);
    assert.doesNotMatch(oldRow.renderedBody ?? '', /NEUTEXT-BETA/);
    assert.match(newRow.renderedBody ?? '', /NEUTEXT-BETA/);
    assert.match(newRow.renderedBody ?? '', /Tilo Reh/);
    const oldPdf = pdfPlainText(await readPdf(cookie, patient.id, first.id));
    const newPdf = pdfPlainText(await readPdf(cookie, patient.id, second.id));
    assert.match(oldPdf, /ALTTEXT-ALPHA/);
    assert.doesNotMatch(oldPdf, /NEUTEXT-BETA/);
    assert.match(newPdf, /NEUTEXT-BETA/);

    const inactive = await send(
      `/api/admin/document-templates/${template.id}/active`,
      cookie,
      'PATCH',
      { active: false },
    );
    assert.equal(inactive.status, 200);
    const denied = await send(
      `/api/patients/${patient.id}/documents/from-template`,
      cookie,
      'POST',
      { templateId: template.id, title: 'Noch eins', text: '' },
    );
    assert.equal(denied.status, 422);
    assert.match(await messageOf(denied), /nicht aktiv/);
  });

  it('zeigt Rezept und Upload im Portal nur nach Freigabe', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Ada Quell', 'ada.rezept@praxis.test');
    const foreign = await createPatient(cookie, 'Lars Holm', 'lars.rezept@praxis.test');
    const recipeTemplate = await createTemplate(
      cookie,
      'prescription',
      'Tee',
      'Einnahme: {{text}}\nFür {{patient.name}}.',
    );
    const hiddenRecipe = await send(`/api/patients/${patient.id}/prescriptions`, cookie, 'POST', {
      templateId: null,
      title: 'Schlaftee',
      text: 'Abends eine Tasse INTERN-REZEPT.',
    });
    assert.equal(hiddenRecipe.status, 201, await hiddenRecipe.clone().text());
    const hidden = (await hiddenRecipe.json()) as PatientDocumentItem;
    assert.equal(hidden.kind, 'prescription');
    assert.equal(hidden.released, false);
    const shownRecipe = await send(`/api/patients/${patient.id}/prescriptions`, cookie, 'POST', {
      templateId: recipeTemplate.id,
      title: 'Fenchel',
      text: 'zweimal täglich',
    });
    assert.equal(shownRecipe.status, 201);
    const shown = (await shownRecipe.json()) as PatientDocumentItem;
    const shownRow = await prisma.patientDocument.findUniqueOrThrow({ where: { id: shown.id } });
    assert.match(shownRow.renderedBody ?? '', /zweimal täglich/);
    assert.match(shownRow.renderedBody ?? '', /Ada Quell/);
    const release = await send(
      `/api/patients/${patient.id}/documents/${shown.id}`,
      cookie,
      'PATCH',
      { released: true },
    );
    assert.equal(release.status, 200);

    const uploaded = await upload(cookie, patient.id, 'Laborbild', true);
    await upload(cookie, patient.id, 'Internakte', false);
    const foreignFile = await upload(cookie, foreign.id, 'Fremdakte', true);

    const onPatient = (await (
      await fetch(`${base}/api/patients/${patient.id}/documents`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as Array<PatientDocumentItem & { patientName: string }>;
    assert.ok(onPatient.every((item) => item.patientName === 'Ada Quell'));
    const titles = onPatient.map((item) => item.title).sort();
    assert.deepEqual(titles, ['Fenchel', 'Internakte', 'Laborbild', 'Schlaftee']);

    const portal = await portalCookie('ada.rezept@praxis.test', patient.id, cookie);
    const documents = await fetch(`${base}/api/portal/documents`, {
      headers: { cookie: pair(portal) },
    });
    assert.equal(documents.status, 200);
    const files = (await documents.json()) as { id: number; title: string; kind: string | null }[];
    assert.deepEqual(files.map((file) => file.title).sort(), ['Fenchel', 'Laborbild']);
    assert.equal(files.find((file) => file.title === 'Fenchel')?.kind, 'prescription');
    const download = await fetch(`${base}/api/portal/documents/${shown.id}/file`, {
      headers: { cookie: pair(portal) },
    });
    assert.equal(download.status, 200);
    assert.match(pdfPlainText(Buffer.from(await download.arrayBuffer())), /zweimal/);
    const blocked = await fetch(`${base}/api/portal/documents/${hidden.id}/file`, {
      headers: { cookie: pair(portal) },
    });
    assert.equal(blocked.status, 404);
    const uploadedFile = await fetch(`${base}/api/portal/documents/${uploaded.id}/file`, {
      headers: { cookie: pair(portal) },
    });
    assert.equal(uploadedFile.status, 200);
    const other = await fetch(`${base}/api/portal/documents/${foreignFile.id}/file`, {
      headers: { cookie: pair(portal) },
    });
    assert.equal(other.status, 404);
  });

  it('nimmt Text und Markdown an und liefert sie zur Anzeige inline', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Tim Text', 'tim.text@praxis.test');
    const markdown = await uploadNamed(
      cookie,
      patient.id,
      'Notiz',
      'verlauf.md',
      '# Verlauf\n\nErste Sitzung.',
    );
    assert.equal(markdown.mimeType, 'text/markdown; charset=utf-8');
    const plain = await uploadNamed(cookie, patient.id, '', 'hinweis.txt', 'Nur ein Hinweis.');
    assert.equal(plain.title, 'hinweis');
    assert.equal(plain.mimeType, 'text/plain; charset=utf-8');

    const inline = await fetch(
      `${base}/api/patients/${patient.id}/documents/${markdown.id}/file?inline=1`,
      { headers: { cookie: pair(cookie) } },
    );
    assert.equal(inline.status, 200);
    assert.match(inline.headers.get('content-disposition') ?? '', /^inline;/);
    assert.match(await inline.text(), /Erste Sitzung/);

    const download = await fetch(`${base}/api/patients/${patient.id}/documents/${plain.id}/file`, {
      headers: { cookie: pair(cookie) },
    });
    assert.equal(download.status, 200);
    assert.match(download.headers.get('content-disposition') ?? '', /^attachment;/);
    assert.equal(await download.text(), 'Nur ein Hinweis.');

    const pdf = await uploadNamed(cookie, patient.id, 'Befund Labor', 'scan01.pdf', '%PDF-1.4');
    const pdfPath = `${base}/api/patients/${patient.id}/documents/${pdf.id}/file`;
    const headers = { cookie: pair(cookie) };
    const shown = await fetch(`${pdfPath}?inline=1`, { headers });
    assert.match(
      shown.headers.get('content-disposition') ?? '',
      /^inline; filename="Befund Labor.pdf"/,
    );
    const saved = await fetch(pdfPath, { headers });
    assert.match(
      saved.headers.get('content-disposition') ?? '',
      /^attachment; filename="scan01.pdf"/,
    );
  });

  it('lässt die Assistenz erzeugen und sperrt die Vorlagenpflege', async () => {
    const admin = await adminCookie();
    const template = await createTemplate(
      admin,
      'consent',
      'Einwilligung',
      'Ich, {{patient.name}}.',
    );
    const patient = await createPatient(admin, 'Ruth Kern', 'ruth.vorlage@praxis.test');
    const roles = (await (
      await fetch(`${base}/api/roles`, { headers: { cookie: pair(admin) } })
    ).json()) as RoleItem[];
    const assistant = roles.find((role) => role.key === 'assistent');
    assert.ok(assistant);
    const user = await send('/api/users', admin, 'POST', {
      username: 'assistenz',
      displayName: 'Assistenz',
      email: 'assistenz@praxis.test',
      password: 'assistenz-passwort',
      passwordRepeat: 'assistenz-passwort',
      roleId: assistant.id,
    });
    assert.equal(user.status, 201, await user.clone().text());
    const cookie = await login('assistenz', 'assistenz-passwort');
    const forbidden = await send('/api/admin/document-templates', cookie, 'POST', {
      kind: 'letter',
      name: 'Nicht erlaubt',
      body: 'Nein',
    });
    assert.equal(forbidden.status, 403);
    const allowed = await generate(cookie, patient.id, template.id, 'Einwilligung Ruth');
    assert.equal(allowed.kind, 'consent');
    const wrong = await send(`/api/patients/${patient.id}/prescriptions`, cookie, 'POST', {
      templateId: template.id,
      title: 'Kein Rezept',
      text: '',
    });
    assert.equal(wrong.status, 422);
    assert.match(await messageOf(wrong), /kein Rezept/);
  });
});

describe('PDF-Vorschau', { concurrency: 1 }, () => {
  // Die Datei-Kennung im Trailer gehört nicht zum Text.
  const textOf = (bytes: Buffer) =>
    pdfPlainText(Buffer.from(bytes.toString('latin1').replace(/\/ID \[.*\]/, ''), 'latin1'));

  async function preview(cookie: string, path: string, body: unknown): Promise<string> {
    const response = await send(`${path}/preview`, cookie, 'POST', body);
    assert.equal(response.status, 200, await response.clone().text());
    assert.match(response.headers.get('content-type') ?? '', /application\/pdf/);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(bytes.subarray(0, 5).toString('latin1'), '%PDF-');
    return textOf(bytes);
  }

  async function snapshot() {
    return {
      documents: await prisma.patientDocument.count(),
      letterheads: await prisma.documentLetterhead.count(),
      audits: await prisma.auditEvent.count(),
      files: readdirSync(scratch, { recursive: true }).map(String).sort(),
      mails: readdirSync(MAIL_DEBUG_DIR).sort(),
    };
  }

  it('zeigt Dokument und Rezept wie beim Erzeugen und speichert nichts', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Gina Schau', 'gina.schau@praxis.test');
    const letter = await createTemplate(cookie, 'letter', 'Schaubrief', 'Hallo {{patient.name}}.');
    const recipe = await createTemplate(cookie, 'prescription', 'Schautee', 'Einnahme: {{text}}');
    const fromTemplate = `/api/patients/${patient.id}/documents/from-template`;
    const prescriptions = `/api/patients/${patient.id}/prescriptions`;
    await prisma.documentLetterhead.deleteMany();

    for (const [path, body] of [
      [fromTemplate, { templateId: letter.id, title: '', text: 'Zusatz' }],
      [prescriptions, { templateId: null, title: 'Tee', text: 'Fuer {{patient.name}}' }],
      [prescriptions, { templateId: recipe.id, title: 'Tee zwei', text: 'abends' }],
    ] as const) {
      const before = await snapshot();
      const shown = await preview(cookie, path, body);
      assert.deepEqual(await snapshot(), before);
      const created = await send(path, cookie, 'POST', body);
      assert.equal(created.status, 201, await created.clone().text());
      const { id } = (await created.json()) as PatientDocumentItem;
      const stored = textOf(await readPdf(cookie, patient.id, id));
      assert.ok(!stored.includes('VORSCHAU'));
      assert.equal(shown, `VORSCHAU${stored}`);
    }

    const long = Array.from({ length: 120 }, (_, index) => `Zeile ${index}`).join('\n');
    const shown = await preview(cookie, fromTemplate, { templateId: letter.id, text: long });
    assert.ok(shown.split('VORSCHAU').length - 1 >= 2);
  });

  it('prüft wie das Erzeugen und verlangt eine Mitarbeiter-Anmeldung', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Hans Pruef', 'hans.pruef@praxis.test');
    const letter = await createTemplate(cookie, 'letter', 'Pruefbrief', 'Text');
    const inactive = await createTemplate(cookie, 'letter', 'Ruhebrief', 'Text');
    await send(`/api/admin/document-templates/${inactive.id}/active`, cookie, 'PATCH', {
      active: false,
    });
    const fromTemplate = `/api/patients/${patient.id}/documents/from-template`;
    const prescriptions = `/api/patients/${patient.id}/prescriptions`;
    for (const [path, body, status] of [
      [fromTemplate, { templateId: inactive.id }, 422],
      [fromTemplate, { templateId: 999999 }, 404],
      [fromTemplate, {}, 400],
      [prescriptions, { templateId: letter.id, title: 'Nein' }, 422],
      [prescriptions, { templateId: null, title: 'Leer', text: '' }, 422],
    ] as const) {
      const shown = await send(`${path}/preview`, cookie, 'POST', body);
      const created = await send(path, cookie, 'POST', body);
      assert.equal(shown.status, status);
      assert.equal(created.status, status);
      assert.equal(await messageOf(shown), await messageOf(created));
    }

    const assistant = await login('assistenz', 'assistenz-passwort');
    const portal = await portalCookie('hans.pruef@praxis.test', patient.id, cookie);
    for (const [path, body] of [
      [fromTemplate, { templateId: letter.id }],
      [prescriptions, { templateId: null, title: 'Tee', text: 'Abends' }],
    ] as const) {
      await preview(assistant, path, body);
      assert.equal((await post(`${path}/preview`, body)).status, 401);
      assert.equal((await send(`${path}/preview`, portal, 'POST', body)).status, 401);
    }
  });
});

describe('Formatierte Vorlagen und Dokumente', { concurrency: 1 }, () => {
  const load = async (cookie: string, id: number) =>
    (await (
      await send(`/api/admin/document-templates/${id}`, cookie, 'GET')
    ).json()) as DocumentTemplateDetail;
  const create = async (cookie: string, path: string, body: unknown) => {
    const response = await send(path, cookie, 'POST', body);
    assert.equal(response.status, 201, await response.clone().text());
    return (await response.json()) as PatientDocumentItem;
  };
  const fontOf = (pdf: Buffer, text: string) =>
    pdfTexts(pdf).findLast((entry) => entry.text.trim() === text)?.font;

  it('bietet ohne Eintrag in der Konfiguration alle Formate an', async () => {
    const response = await send('/api/editor-config', await adminCookie(), 'GET');
    const config = (await response.json()) as EditorConfig;
    assert.deepEqual(config.vorlagen, ['ueberschriften', 'listen', 'fett', 'kursiv', 'links']);
  });

  it('übernimmt die Formatierung in Vorschau und PDF und maskiert Werte', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, '*Stern* Name', 'stern@praxis.test');
    const template = await createTemplate(
      cookie,
      'letter',
      'Formatiert',
      '# Anamnese\n\n**{{patient.name}}**\n\n{{text}}',
    );
    assert.equal((await load(cookie, template.id)).bodyMarkdown, true);
    const path = `/api/patients/${patient.id}/documents/from-template`;
    const body = { templateId: template.id, text: '- *Zusatzpunkt*' };

    const shown = await send(`${path}/text-preview`, cookie, 'POST', body);
    assert.equal(shown.status, 200);
    const preview = (await shown.json()) as DocumentTextPreview;
    assert.equal(preview.markdown, true);
    assert.equal((await post(`${path}/text-preview`, body)).status, 401);
    assert.equal(await prisma.patientDocument.count({ where: { patientId: patient.id } }), 0);

    const document = await create(cookie, path, body);
    const row = await prisma.patientDocument.findUniqueOrThrow({ where: { id: document.id } });
    assert.equal(row.renderedBody, preview.body);
    assert.equal(row.renderedBodyMarkdown, true);
    const pdf = await readPdf(cookie, patient.id, document.id);
    assert.equal(fontOf(pdf, 'Anamnese'), 'Helvetica-Bold');
    assert.equal(fontOf(pdf, '*Stern* Name'), 'Helvetica-Bold');
    assert.equal(fontOf(pdf, 'Zusatzpunkt'), 'Helvetica-Oblique');

    const recipes = `/api/patients/${patient.id}/prescriptions`;
    const free = await create(cookie, recipes, { title: 'Frei', text: '**Tropfen**' });
    assert.equal(fontOf(await readPdf(cookie, patient.id, free.id), 'Tropfen'), 'Helvetica-Bold');
    const recipe = await createTemplate(cookie, 'prescription', 'Rezeptformat', 'Rp. {{text}}');
    const filled = await create(cookie, recipes, {
      templateId: recipe.id,
      title: 'Mit Vorlage',
      text: '*Tinktur*',
    });
    assert.equal(
      fontOf(await readPdf(cookie, patient.id, filled.id), 'Tinktur'),
      'Helvetica-Oblique',
    );
    const empty = await send(recipes, cookie, 'POST', { title: 'Leer', text: '---' });
    assert.equal(empty.status, 422);
  });

  it('lässt bestehende Vorlagen und Dokumente unverändert', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Alt Bestand', 'alt@praxis.test');
    const now = new Date();
    const original = '# Roh **roh**\n\n\n{{patient.name}}';
    const legacy = await prisma.documentTemplate.create({
      data: { kind: 'letter', name: 'Bestand', body: original, createdAt: now, updatedAt: now },
    });
    const path = `/api/admin/document-templates/${legacy.id}`;
    const opened = await load(cookie, legacy.id);
    assert.equal(opened.bodyMarkdown, false);
    assert.notEqual(opened.body, original);

    const saved = await send(path, cookie, 'PATCH', { name: 'Bestand', body: opened.body });
    assert.equal(saved.status, 200);
    assert.equal((await load(cookie, legacy.id)).audit.length, 0);
    const row = await prisma.documentTemplate.findUniqueOrThrow({ where: { id: legacy.id } });
    assert.equal(row.body, original);
    assert.equal(row.bodyMarkdown, false);

    const document = await generate(cookie, patient.id, legacy.id, 'Alt');
    const stored = await prisma.patientDocument.findUniqueOrThrow({ where: { id: document.id } });
    assert.equal(stored.renderedBody, '# Roh **roh**\n\n\nAlt Bestand');
    assert.equal(stored.renderedBodyMarkdown, false);
    const before = await readPdf(cookie, patient.id, document.id);
    assert.equal(fontOf(before, '# Roh **roh**'), 'Helvetica');

    const changed = await send(path, cookie, 'PATCH', {
      name: 'Bestand',
      body: `${opened.body} **neu**`,
    });
    assert.equal(((await changed.json()) as DocumentTemplateDetail).bodyMarkdown, true);
    assert.ok(before.equals(await readPdf(cookie, patient.id, document.id)));
  });

  it('nimmt lange Texte vollständig an', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Lang Text', 'lang@praxis.test');
    const now = new Date();
    const legacy = await prisma.documentTemplate.create({
      data: {
        kind: 'letter',
        name: 'Langer Bestand',
        body: '*a* '.repeat(5000).trim(),
        createdAt: now,
        updatedAt: now,
      },
    });
    const opened = await load(cookie, legacy.id);
    assert.ok(opened.body.length > 20_000);
    const saved = await send(`/api/admin/document-templates/${legacy.id}`, cookie, 'PATCH', {
      name: 'Langer Bestand',
      body: opened.body,
    });
    assert.equal(saved.status, 200);

    const long = `${'ä'.repeat(19_990)} SCHLUSS`;
    const template = await createTemplate(cookie, 'letter', 'Lang', long);
    const document = await create(cookie, `/api/patients/${patient.id}/documents/from-template`, {
      templateId: template.id,
      text: `${'ö'.repeat(19_990)} ENDE`,
    });
    const row = await prisma.patientDocument.findUniqueOrThrow({ where: { id: document.id } });
    assert.equal(row.renderedBody, `${long}\n\n${'ö'.repeat(19_990)} ENDE`);
  });
});

async function createTemplate(
  cookie: string,
  kind: string,
  name: string,
  body: string,
): Promise<{ id: number }> {
  const response = await send('/api/admin/document-templates', cookie, 'POST', {
    kind,
    name,
    body,
  });
  assert.equal(response.status, 201, await response.clone().text());
  return (await response.json()) as { id: number };
}

async function generate(
  cookie: string,
  patientId: number,
  templateId: number,
  title: string,
): Promise<PatientDocumentItem> {
  const response = await send(
    `/api/patients/${patientId}/documents/from-template`,
    cookie,
    'POST',
    { templateId, title, text: '' },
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

async function uploadNamed(
  cookie: string,
  patientId: number,
  title: string,
  fileName: string,
  body: string,
): Promise<PatientDocumentItem> {
  const form = new FormData();
  form.set('title', title);
  form.set('file', new Blob([body]), fileName);
  const response = await fetch(`${base}/api/patients/${patientId}/documents`, {
    method: 'POST',
    headers: { cookie: pair(cookie) },
    body: form,
  });
  assert.equal(response.status, 201, await response.clone().text());
  return (await response.json()) as PatientDocumentItem;
}

async function upload(
  cookie: string,
  patientId: number,
  title: string,
  released: boolean,
): Promise<{ id: number }> {
  const form = new FormData();
  form.set('title', title);
  form.set('file', new Blob([Buffer.from('%PDF-1.4\n%%EOF\n')]), `${title}.pdf`);
  const response = await fetch(`${base}/api/patients/${patientId}/documents`, {
    method: 'POST',
    headers: { cookie: pair(cookie) },
    body: form,
  });
  assert.equal(response.status, 201, await response.clone().text());
  const created = (await response.json()) as { id: number };
  if (!released) return created;
  const patched = await send(
    `/api/patients/${patientId}/documents/${created.id}`,
    cookie,
    'PATCH',
    {
      released: true,
    },
  );
  assert.equal(patched.status, 200);
  return created;
}

async function portalCookie(email: string, patientId: number, staff: string): Promise<string> {
  const beforeInvite = new Set(readdirSync(MAIL_DEBUG_DIR));
  const invited = await send(`/api/patients/${patientId}/portal-invite`, staff, 'POST');
  assert.equal(invited.status, 200, await invited.clone().text());
  const inviteFile = readdirSync(MAIL_DEBUG_DIR).find(
    (name) => name.endsWith('.txt') && !beforeInvite.has(name),
  );
  assert.ok(inviteFile);
  const token = tokenFrom(readFileSync(join(MAIL_DEBUG_DIR, inviteFile), 'utf8'));
  const confirmed = await post('/api/portal/confirm', { token });
  assert.equal(confirmed.status, 200, await confirmed.clone().text());
  const beforeCode = new Set(readdirSync(MAIL_DEBUG_DIR));
  const requested = await post('/api/portal/login-code', { email });
  assert.equal(requested.status, 200);
  const codeFile = readdirSync(MAIL_DEBUG_DIR).find(
    (name) => name.endsWith('.txt') && !beforeCode.has(name),
  );
  assert.ok(codeFile);
  const code = codeFrom(readFileSync(join(MAIL_DEBUG_DIR, codeFile), 'utf8'));
  const loginResponse = await post('/api/portal/login', { email, code });
  assert.equal(loginResponse.status, 200, await loginResponse.clone().text());
  const cookie = setCookies(loginResponse).find((line) =>
    line.startsWith(`${PORTAL_SESSION_COOKIE}=`),
  );
  assert.ok(cookie);
  return cookie;
}

function tokenFrom(raw: string): string {
  const match = raw.match(/portal\/einladung\?token=([A-Za-z0-9_-]+)/);
  return match?.[1] ?? '';
}

function codeFrom(raw: string): string {
  const match = raw.match(/lautet (\d{6})/);
  return match?.[1] ?? '';
}

function provisionDatabase(): void {
  const sql = [
    "CREATE USER IF NOT EXISTS 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    "ALTER USER 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    'DROP DATABASE IF EXISTS hp_document_template_test',
    'CREATE DATABASE hp_document_template_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci',
    "GRANT ALL PRIVILEGES ON hp_document_template_test.* TO 'hp'@'127.0.0.1'",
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
  assert.equal(response.status, 201, await response.clone().text());
  return (await response.json()) as PatientRecord;
}

async function adminCookie(): Promise<string> {
  return login('admin', password);
}

async function login(username: string, secret: string): Promise<string> {
  const response = await post('/api/auth/login', { username, password: secret });
  assert.equal(response.status, 200, await response.clone().text());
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

function restore(name: 'HP_CONFIG_PATH' | 'HP_WEB_ROOT' | 'TZ', value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name];
    return;
  }
  process.env[name] = value;
}
