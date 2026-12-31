import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { todayInBerlin, type StatisticsReport } from '@hp/shared';
import { load } from 'js-yaml';
import type {
  BillableSession,
  InvoiceDetail,
  InvoiceListResponse,
  PatientDetail,
  PatientRecord,
  RoleItem,
  SessionDetail,
  SessionListItem,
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
import { pdfPlainText } from '../documents/document-pdf';
import { PortalContentService } from '../portal/portal-content.service';
import { pdfTexts } from '../markdown/pdf-texts.test-helper';
import { LINE_TEXT_MAX, germanDate } from './invoice-rules';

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
    assert.equal(match?.excerpt, 'Wärmflasche und Ruhe');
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
    assert.equal(detail.indicators.openInvoiceAmount, '123.80');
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

describe('Stornierung', { concurrency: 1 }, () => {
  it('erzeugt eine Stornorechnung mit nächster Nummer und negativen Beträgen', async () => {
    const cookie = await adminCookie();
    await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: false });
    const patient = await createPatient(cookie, 'Ute Storno', 'ute.storno@praxis.test');
    const original = await issue(
      cookie,
      invoiceBody(patient.id, [
        line({ text: 'Heilbehandlung', unitPrice: '100.00' }),
        line({ text: 'Pflegeöl', quantity: '2', unitPrice: '10.50', vat: true }),
      ]),
    );
    assert.equal(original.cancellationStatus, null);
    const rowBefore = await prisma.invoice.findUniqueOrThrow({ where: { id: original.id } });
    const pdfBefore = readFileSync(rowBefore.pdfPath);
    const yamlBefore = readFileSync(rowBefore.yamlPath);
    sink.messages.length = 0;

    const storno = await cancel(cookie, original.id, { reason: 'Falscher Betrag' });
    assert.equal(sink.messages.length, 0);
    const row = await prisma.invoice.findUniqueOrThrow({ where: { id: storno.id } });
    assert.equal(row.sequence, rowBefore.sequence + 1);
    assert.equal(
      storno.number,
      rowBefore.number.replace(/\d{4}$/, String(row.sequence).padStart(4, '0')),
    );
    assert.equal(storno.issuedOn, todayInBerlin());
    assert.deepEqual(storno.totals, {
      exemptNet: '-100.00',
      taxableNet: '-21.00',
      vatAmount: '-3.99',
      grossAmount: '-124.99',
    });
    assert.deepEqual(
      storno.lines.map((item) => [item.text, item.quantity, item.unitPrice, item.lineNet]),
      [
        ['Heilbehandlung', '1', '-100.00', '-100.00'],
        ['Pflegeöl', '2', '-10.50', '-21.00'],
      ],
    );
    assert.equal(storno.taxNote, original.taxNote);
    assert.equal(storno.cancellationStatus, 'cancellation');
    assert.equal(storno.cancellationReason, 'Falscher Betrag');
    assert.deepEqual(storno.cancellationLink, {
      id: original.id,
      number: original.number,
      issuedOn: original.issuedOn,
    });

    const pdf = readFileSync(row.pdfPath);
    const text = pdfPlainText(pdf);
    assert.match(text, /Stornorechnung/);
    assert.ok(
      text.includes(`Storno zu Rechnung ${original.number} vom ${germanDate(original.issuedOn)}`),
    );
    assert.match(text, /Falscher Betrag/);
    assert.match(text, /-124,99/);
    assert.match(pdfBefore.toString('latin1'), /\/Subtype \/Image/);
    assert.doesNotMatch(pdf.toString('latin1'), /\/Subtype \/Image/);
    const yaml = readFileSync(row.yamlPath, 'utf8');
    assert.match(yaml, /type: cancellation/);
    assert.ok(yaml.includes(`original_number: ${original.number}`));
    assert.match(yaml, /gross: "-124\.99"|gross: -124\.99/);

    const marked = await read<InvoiceDetail>(`/api/invoices/${original.id}`, cookie);
    assert.equal(marked.cancellationStatus, 'cancelled');
    assert.equal(marked.cancellationReason, 'Falscher Betrag');
    assert.deepEqual(marked.cancellationLink, {
      id: storno.id,
      number: storno.number,
      issuedOn: storno.issuedOn,
    });
    assert.deepEqual(
      { ...marked, cancellationStatus: null, cancellationLink: null, cancellationReason: null },
      original,
    );
    assert.deepEqual(
      await prisma.invoice.findUniqueOrThrow({ where: { id: original.id } }),
      rowBefore,
    );
    assert.ok(readFileSync(rowBefore.pdfPath).equals(pdfBefore));
    assert.ok(readFileSync(rowBefore.yamlPath).equals(yamlBefore));

    const audit = await prisma.auditEvent.findMany({
      where: { entityType: 'invoice', entityId: String(original.id) },
      orderBy: { id: 'desc' },
    });
    assert.equal(
      (audit[0]?.after as { cancellationNumber?: string }).cancellationNumber,
      storno.number,
    );

    const list = async (filter: string) =>
      (
        await read<InvoiceListResponse>(`/api/invoices?patientId=${patient.id}${filter}`, cookie)
      ).items.map((item) => [item.id, item.cancellationStatus]);
    assert.deepEqual(await list(''), [
      [storno.id, 'cancellation'],
      [original.id, 'cancelled'],
    ]);
    assert.deepEqual(await list('&payment=cancelled'), [[original.id, 'cancelled']]);
    assert.deepEqual(await list('&payment=cancellation'), [[storno.id, 'cancellation']]);
    assert.deepEqual(await list('&payment=open'), []);
    assert.deepEqual(await list('&reminder=open'), []);

    const portal = await app.get(PortalContentService).invoices(patient.id);
    assert.deepEqual(
      portal.map((item) => [item.id, item.cancellationStatus, item.cancelledBy, item.cancels]),
      [
        [storno.id, 'cancellation', null, { id: original.id, number: original.number }],
        [original.id, 'cancelled', { id: storno.id, number: storno.number }, null],
      ],
    );
    await app.get(PortalContentService).invoicePdf(patient.id, storno.id);

    for (const [invoice, status] of [
      [original, 'cancelled'],
      [storno, 'cancellation'],
    ] as const) {
      const token = invoice.downloadPath.split('/').pop() ?? '';
      sink.messages.length = 0;
      await fetch(`${base}/api/download/${token}/code`, { method: 'POST' });
      const code = sink.messages.join('\n').match(/lautet (\d{6})/)?.[1] ?? '';
      const verified = await fetch(`${base}/api/download/${token}/verify`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      assert.equal(verified.status, 200, await verified.clone().text());
      assert.equal(
        ((await verified.json()) as { cancellationStatus: string }).cancellationStatus,
        status,
      );
      const downloadCookie = pair(
        setCookies(verified).find((value) => value.startsWith(`${DOWNLOAD_COOKIE}=`)) ?? '',
      );
      const session = await read<{ cancellationStatus: string }>(
        `/api/download/${token}/session`,
        downloadCookie,
      );
      assert.equal(session.cancellationStatus, status);
      const file = await send(`/api/download/${token}/pdf`, downloadCookie, 'GET');
      assert.equal(file.status, 200);
    }
  });

  it('lehnt zweite Stornierung, Teilstornierung und Storno einer Stornorechnung ab', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Vera Doppelt', 'vera.doppelt@praxis.test');
    const original = await issue(cookie, invoiceBody(patient.id));
    const partial = await send(`/api/invoices/${original.id}/cancel`, cookie, 'POST', {
      lines: [original.lines[0]?.id],
    });
    assert.equal(partial.status, 400);
    const results = await Promise.all([
      send(`/api/invoices/${original.id}/cancel`, cookie, 'POST', {}),
      send(`/api/invoices/${original.id}/cancel`, cookie, 'POST', {}),
    ]);
    assert.deepEqual(results.map((result) => result.status).sort(), [201, 409]);
    const storno = (await results.find((result) => result.status === 201)?.json()) as InvoiceDetail;
    assert.equal(storno.cancellationReason, null);
    const again = await send(`/api/invoices/${original.id}/cancel`, cookie, 'POST', {});
    assert.equal(again.status, 409);
    const nested = await send(`/api/invoices/${storno.id}/cancel`, cookie, 'POST', {});
    assert.equal(nested.status, 422);
    const missing = await send('/api/invoices/999999/cancel', cookie, 'POST', {});
    assert.equal(missing.status, 404);
    assert.equal(await prisma.invoice.count({ where: { patientId: patient.id } }), 2);
  });

  it('gibt übernommene Sitzungen wieder frei und behält den Verlauf', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Willi Frei', 'willi.frei@praxis.test');
    const session = await createSession(cookie, patient.id);
    const body = invoiceBody(patient.id, [
      line({ unit: 'Sitzung', sessionNoteId: session.id, billingMode: 'flat' }),
    ]);
    const original = await issue(cookie, body);
    const link = { id: original.id, number: original.number };
    const billed = await read<SessionDetail>(`/api/sessions/${session.id}`, cookie);
    assert.deepEqual(billed.invoice, link);
    assert.equal(billed.audit[0]?.after?.invoiceNumber, original.number);
    assert.equal(billed.audit[0]?.invoiceId, original.id);
    const own = await read<SessionListItem[]>(`/api/patients/${patient.id}/sessions`, cookie);
    assert.deepEqual(own[0]?.invoice, link);
    const storno = await cancel(cookie, original.id);
    const freed = await read<SessionDetail>(`/api/sessions/${session.id}`, cookie);
    assert.equal(freed.invoice, null);
    assert.equal(freed.audit[0]?.invoiceId, original.id);
    const stored = await prisma.sessionNote.findUniqueOrThrow({ where: { id: session.id } });
    assert.equal(stored.billingStatus, 'unbilled');
    const marked = await read<InvoiceDetail>(`/api/invoices/${original.id}`, cookie);
    assert.equal(marked.lines[0]?.sessionNoteId, null);
    assert.equal(marked.lines[0]?.cancelledSessionNoteId, session.id);
    assert.equal(storno.lines[0]?.sessionNoteId, null);
    assert.equal(storno.lines[0]?.cancelledSessionNoteId, session.id);
    const audit = await prisma.auditEvent.findMany({
      where: { entityType: 'session_note', entityId: String(session.id) },
      orderBy: { id: 'desc' },
    });
    assert.deepEqual(audit[0]?.before, { billingStatus: 'billed', invoiceNumber: original.number });
    const offered = await read<BillableSession[]>(
      `/api/invoices/billable-sessions?patientId=${patient.id}`,
      cookie,
    );
    assert.ok(offered.some((item) => item.id === session.id));
    const next = await issue(cookie, body);
    assert.equal(next.lines[0]?.sessionNoteId, session.id);
  });

  it('zählt stornierte Rechnungen und Stornorechnungen nicht in der Statistik', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Xenia Zahl', 'xenia.zahl@praxis.test');
    const start = await read<StatisticsReport>('/api/statistics', cookie);
    const open = await issue(cookie, invoiceBody(patient.id));
    const paid = await issue(cookie, invoiceBody(patient.id));
    await send(`/api/invoices/${paid.id}/payment`, cookie, 'PATCH', { status: 'paid' });
    const during = await read<StatisticsReport>('/api/statistics', cookie);
    assert.equal(during.openInvoices, start.openInvoices + 1);
    assert.notEqual(during.revenueTotal, start.revenueTotal);
    // Ein Original aus einem früheren Jahr zeigt, dass die Stornorechnung nichts abzieht.
    const earlier = await issue(cookie, invoiceBody(patient.id));
    await prisma.invoice.update({
      where: { id: earlier.id },
      data: { issuedOn: new Date('2020-05-05T00:00:00Z') },
    });
    for (const invoice of [open, paid, earlier]) await cancel(cookie, invoice.id);
    assert.deepEqual(await read<StatisticsReport>('/api/statistics', cookie), start);
    const detail = await read<PatientDetail>(`/api/patients/${patient.id}`, cookie);
    assert.equal(detail.indicators.openInvoices, 0);
    const kept = await read<InvoiceDetail>(`/api/invoices/${paid.id}`, cookie);
    assert.equal(kept.cancellationStatus, 'cancelled');
    assert.equal(kept.paymentStatus, 'paid');
  });

  it('versendet keine Zahlungserinnerung an stornierte und Stornorechnungen', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Yara Ruhe', 'yara.ruhe@praxis.test');
    const original = await issue(cookie, invoiceBody(patient.id));
    const storno = await cancel(cookie, original.id);
    sink.messages.length = 0;
    for (const invoice of [original, storno]) {
      const path = `/api/invoices/${invoice.id}`;
      assert.equal((await send(`${path}/reminder`, cookie, 'POST', undefined, base)).status, 422);
      assert.equal(
        (await send(`${path}/payment`, cookie, 'PATCH', { status: 'paid' })).status,
        422,
      );
    }
    assert.equal(
      (await send(`/api/invoices/${original.id}/resend`, cookie, 'POST', undefined, base)).status,
      422,
    );
    assert.equal(sink.messages.length, 0);
    const resent = await send(`/api/invoices/${storno.id}/resend`, cookie, 'POST', undefined, base);
    assert.equal(resent.status, 200);
    assert.match(sink.messages.join('\n'), /Subject: Stornorechnung/);
  });

  it('sendet die Storno-Mail nur auf Wunsch und storniert bei Versandfehler nicht', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Zoe Mail', 'zoe.mail@praxis.test');
    const session = await createSession(cookie, patient.id);
    const original = await issue(
      cookie,
      invoiceBody(patient.id, [
        line({ unit: 'Sitzung', sessionNoteId: session.id, billingMode: 'flat' }),
      ]),
    );
    const smtp = {
      host: '127.0.0.1',
      port: sink.port,
      secure: false,
      user: 'mailer',
      password: 'mail-geheim',
      fromAddress: 'praxis@praxis.test',
      fromName: 'Praxis Nord',
    };
    assert.equal((await send('/api/admin/smtp', cookie, 'PUT', { ...smtp, port: 1 })).status, 200);
    try {
      const failed = await send(
        `/api/invoices/${original.id}/cancel`,
        cookie,
        'POST',
        { send: true },
        base,
      );
      assert.equal(failed.status, 422);
    } finally {
      await send('/api/admin/smtp', cookie, 'PUT', smtp);
    }
    assert.deepEqual(await read<InvoiceDetail>(`/api/invoices/${original.id}`, cookie), original);
    const stored = await prisma.sessionNote.findUniqueOrThrow({ where: { id: session.id } });
    assert.equal(stored.billingStatus, 'billed');

    sink.messages.length = 0;
    const storno = await cancel(cookie, original.id, { send: true });
    assert.equal(sink.messages.length, 1);
    assert.match(sink.messages[0] ?? '', /zoe\.mail@praxis\.test/);
    assert.match(sink.messages[0] ?? '', /Subject: Stornorechnung/);
    assert.ok((sink.messages[0] ?? '').includes(storno.downloadPath));

    const other = await issue(cookie, invoiceBody(patient.id));
    await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: true });
    try {
      sink.messages.length = 0;
      mkdirSync(MAIL_DEBUG_DIR, { recursive: true });
      const before = new Set(readdirSync(MAIL_DEBUG_DIR));
      const debugged = await cancel(cookie, other.id, { send: true });
      assert.equal(sink.messages.length, 0);
      const mail = readdirSync(MAIL_DEBUG_DIR)
        .filter((name) => !before.has(name))
        .map((name) => readFileSync(join(MAIL_DEBUG_DIR, name), 'utf8'))
        .join('\n');
      assert.ok(mail.includes(debugged.downloadPath));
      const year = debugged.issuedOn.slice(0, 4);
      assert.ok(
        readdirSync(join(scratch, 'invoices', '_debug', year)).includes(`${debugged.number}.yaml`),
      );
    } finally {
      await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: false });
    }
  });

  it('hängt ZUGFeRD an die Stornorechnung', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Anke Zug', 'anke.zug@praxis.test');
    const original = await issue(cookie, invoiceBody(patient.id));
    await prisma.invoiceSettings.updateMany({ data: { zugferdEnabled: true } });
    try {
      const storno = await cancel(cookie, original.id);
      const row = await prisma.invoice.findUniqueOrThrow({ where: { id: storno.id } });
      assert.match(readFileSync(row.pdfPath).toString('latin1'), /factur-x\.xml/);
    } finally {
      await prisma.invoiceSettings.updateMany({ data: { zugferdEnabled: false } });
    }
  });

  it('erlaubt die Stornierung dem Heilpraktiker und verwehrt sie dem Assistenten', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Ben Recht', 'ben.recht@praxis.test');
    const original = await issue(cookie, invoiceBody(patient.id));
    const roles = await read<RoleItem[]>('/api/roles', cookie);
    const loginAs = async (key: string) => {
      const username = `storno-${key}`;
      const user = await send('/api/users', cookie, 'POST', {
        username,
        displayName: username,
        email: `${username}@praxis.test`,
        password,
        passwordRepeat: password,
        roleId: roles.find((role) => role.key === key)?.id,
      });
      assert.equal(user.status, 201, await user.clone().text());
      const login = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      return setCookies(login).find((value) => value.startsWith(`${SESSION_COOKIE}=`)) ?? '';
    };
    const assistant = await loginAs('assistent');
    const rejected = await send(`/api/invoices/${original.id}/cancel`, assistant, 'POST', {});
    assert.equal(rejected.status, 403);
    const storno = await cancel(await loginAs('heilpraktiker'), original.id);
    assert.equal(storno.cancellationStatus, 'cancellation');
  });
});

describe('Vorschau', { concurrency: 1 }, () => {
  const path = '/api/invoices/preview';

  async function preview(cookie: string, body: unknown): Promise<Buffer> {
    const response = await send(path, cookie, 'POST', body, base);
    assert.equal(response.status, 200, await response.clone().text());
    assert.match(response.headers.get('content-type') ?? '', /application\/pdf/);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(bytes.subarray(0, 5).toString('latin1'), '%PDF-');
    return bytes;
  }

  async function snapshot() {
    return {
      sequences: await prisma.invoiceYearSequence.findMany(),
      invoices: await prisma.invoice.count(),
      lines: await prisma.invoiceLine.count(),
      layouts: await prisma.invoiceLayout.count(),
      audits: await prisma.auditEvent.count(),
      practice: await prisma.practice.findMany(),
      sessions: await prisma.sessionNote.findMany({ orderBy: { id: 'asc' } }),
      files: readdirSync(scratch, { recursive: true }).map(String).sort(),
      debugMails: readdirSync(MAIL_DEBUG_DIR).sort(),
      mails: sink.messages.length,
    };
  }

  it('vergibt keine Nummer, speichert nichts, versendet nichts und ändert keine Sitzung', async () => {
    const cookie = await adminCookie();
    await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: false });
    mkdirSync(MAIL_DEBUG_DIR, { recursive: true });
    const patient = await createPatient(cookie, 'Clara Blick', 'clara.blick@praxis.test');
    const session = await createSession(cookie, patient.id);
    const previous = await issue(cookie, invoiceBody(patient.id));
    const previousRow = await prisma.invoice.findUniqueOrThrow({ where: { id: previous.id } });
    await prisma.invoiceLayout.deleteMany();
    const body = {
      ...invoiceBody(patient.id, [
        line({ text: 'Sitzungstext', sessionNoteId: session.id, billingMode: 'time' }),
        line({ text: 'Pflegeoel', quantity: '2', unitPrice: '10.00', vat: true }),
      ]),
      practice: { ...practice, name: 'Andere Praxis' },
    };

    const before = await snapshot();
    const pdf = await preview(cookie, body);
    await preview(cookie, body);
    assert.deepEqual(await snapshot(), before);
    const stored = await prisma.sessionNote.findUniqueOrThrow({ where: { id: session.id } });
    assert.equal(stored.billingStatus, 'unbilled');

    await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: true });
    try {
      const debugBefore = await snapshot();
      await preview(cookie, body);
      assert.deepEqual(await snapshot(), debugBefore);
    } finally {
      await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: false });
    }

    const next = await issue(cookie, body);
    const nextRow = await prisma.invoice.findUniqueOrThrow({ where: { id: next.id } });
    assert.equal(nextRow.sequence, previousRow.sequence + 1);

    // Kennzeichnung und Nummer unterscheiden sich, der übrige Text ist gleich.
    const compact = (bytes: Buffer) =>
      pdfPlainText(
        Buffer.from(bytes.toString('latin1').replace(/\/ID \[.*\]/, ''), 'latin1'),
      ).replace(/\s+/g, '');
    const shown = compact(pdf);
    const issued = compact(readFileSync(nextRow.pdfPath));
    assert.ok(shown.startsWith('VORSCHAU'));
    assert.ok(!shown.includes(next.number));
    assert.ok(!issued.includes('VORSCHAU'));
    assert.equal(shown.slice('VORSCHAU'.length), issued.replaceAll(next.number, 'VORSCHAU'));
    assert.match(pdf.toString('latin1'), /\/Subtype \/Image/);

    const billed = await send(path, cookie, 'POST', body, base);
    assert.equal(billed.status, 409);
  });

  it('kennzeichnet jede Seite und lässt einen leeren Nummernkreis unberührt', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Dora Seite', 'dora.seite@praxis.test');
    await prisma.invoiceSettings.updateMany({ data: { numberPattern: 'V-{nummer}' } });
    try {
      const lines = Array.from({ length: 40 }, (_, index) => line({ text: `Posten ${index}` }));
      const text = pdfPlainText(await preview(cookie, invoiceBody(patient.id, lines)));
      assert.match(text, /Seite 2/);
      // Schriftzug auf mindestens zwei Seiten, Nummer im Kopf und im Zahlungshinweis.
      assert.ok(text.split('VORSCHAU').length - 1 >= 4);
      assert.equal(await prisma.invoiceYearSequence.count({ where: { year: 0 } }), 0);
    } finally {
      await prisma.invoiceSettings.updateMany({ data: { numberPattern: 'RE-{jahr}-{nummer}' } });
    }
  });

  it('prüft wie die Ausstellung', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Emil Pruef', 'emil.pruef@praxis.test');
    const same = async (body: unknown, status: number) => {
      const shown = await send(path, cookie, 'POST', body, base);
      const created = await send('/api/invoices', cookie, 'POST', body, base);
      assert.equal(shown.status, status, await shown.clone().text());
      assert.equal(created.status, status);
      assert.deepEqual(await shown.json(), await created.json());
    };
    await same({ ...invoiceBody(patient.id), lines: [] }, 400);
    await same({ ...invoiceBody(patient.id), title: ' ' }, 422);
    await same(invoiceBody(patient.id, [line({ unitPrice: '-1' })]), 422);
    await same(invoiceBody(999999), 404);

    await prisma.practice.updateMany({ data: { street: '' } });
    try {
      await same({ ...invoiceBody(patient.id), practice: undefined }, 422);
    } finally {
      await prisma.practice.updateMany({ data: practice });
    }

    await prisma.invoiceSettings.updateMany({ data: { zugferdEnabled: true } });
    try {
      await preview(cookie, invoiceBody(patient.id));
      await prisma.patient.update({ where: { id: patient.id }, data: { city: '' } });
      await same(invoiceBody(patient.id), 422);
    } finally {
      await prisma.invoiceSettings.updateMany({ data: { zugferdEnabled: false } });
    }
  });

  it('erlaubt die Vorschau dem Heilpraktiker und verwehrt sie dem Assistenten', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Fritz Recht', 'fritz.recht@praxis.test');
    const roles = await read<RoleItem[]>('/api/roles', cookie);
    const loginAs = async (key: string) => {
      const username = `vorschau-${key}`;
      const user = await send('/api/users', cookie, 'POST', {
        username,
        displayName: username,
        email: `${username}@praxis.test`,
        password,
        passwordRepeat: password,
        roleId: roles.find((role) => role.key === key)?.id,
      });
      assert.equal(user.status, 201, await user.clone().text());
      const login = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      return setCookies(login).find((value) => value.startsWith(`${SESSION_COOKIE}=`)) ?? '';
    };
    const body = invoiceBody(patient.id);
    assert.equal((await send(path, await loginAs('assistent'), 'POST', body, base)).status, 403);
    assert.equal((await send(path, '', 'POST', body, base)).status, 401);
    await preview(await loginAs('heilpraktiker'), body);
  });
});

describe('Formatierte Positionstexte', { concurrency: 1 }, () => {
  async function offer(cookie: string, patientId: number, content: string) {
    const created = await send(`/api/patients/${patientId}/sessions`, cookie, 'POST', {
      date: '2026-06-01',
      durationMinutes: 50,
      content,
    });
    assert.equal(created.status, 201, await created.clone().text());
    const session = (await created.json()) as SessionRecord;
    const offered = await read<BillableSession[]>(
      `/api/invoices/billable-sessions?patientId=${patientId}`,
      cookie,
    );
    const match = offered.find((item) => item.id === session.id);
    assert.ok(match);
    return line({ text: match.text, sessionNoteId: session.id, billingMode: 'flat' });
  }

  async function preview(cookie: string, body: unknown): Promise<Buffer> {
    const response = await send('/api/invoices/preview', cookie, 'POST', body, base);
    assert.equal(response.status, 200, await response.clone().text());
    return Buffer.from(await response.arrayBuffer());
  }

  const archived = async (id: number) => {
    const row = await prisma.invoice.findUniqueOrThrow({ where: { id } });
    const yaml = load(readFileSync(row.yamlPath, 'utf8')) as { items: { label: string }[] };
    return { pdf: readFileSync(row.pdfPath), labels: yaml.items.map((item) => item.label) };
  };

  it('übernimmt Formatierung in Vorschau, Detail, PDF, Portal und Storno', async () => {
    const cookie = await adminCookie();
    await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: false });
    const patient = await createPatient(cookie, 'Gesa Format', 'gesa.format@praxis.test');
    const content = 'Erster **fetter** Absatz\n\nZweiter Absatz\n\n- eins\n- zwei';
    const taken = await offer(cookie, patient.id, content);
    assert.equal(taken.text, `Behandlung am 01.06.2026 (50 Min.)\n\n${content}`);
    const body = invoiceBody(patient.id, [taken]);
    const shown = await preview(cookie, body);
    const invoice = await issue(cookie, body);
    const storno = await cancel(cookie, invoice.id);
    const file = await app.get(PortalContentService).invoicePdf(patient.id, invoice.id);
    const chunks: Buffer[] = [];
    for await (const chunk of file.getStream()) chunks.push(Buffer.from(chunk));
    const pdfs = [shown, Buffer.concat(chunks)];
    for (const item of [invoice, storno]) {
      const detail = await read<InvoiceDetail>(`/api/invoices/${item.id}`, cookie);
      assert.equal(detail.lines[0]?.text, taken.text);
      assert.equal(detail.lines[0]?.textMarkdown, true);
      const stored = await archived(item.id);
      assert.deepEqual(stored.labels, [
        'Behandlung am 01.06.2026 (50 Min.)\n\nErster fetter Absatz\n\nZweiter Absatz\n\n• eins\n• zwei',
      ]);
      pdfs.push(stored.pdf);
    }
    for (const pdf of pdfs) {
      const texts = pdfTexts(pdf);
      assert.equal(texts.find((item) => item.text.trim() === 'fetter')?.font, 'Helvetica-Bold');
      assert.equal(texts.filter((item) => item.text === '•').length, 2);
    }
  });

  it('verarbeitet 40 lange Positionen in Vorschau, Ausstellung und Storno', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Hugo Lang', 'hugo.lang@praxis.test');
    const content = `${'Übung für Rücken '.repeat(1200).slice(0, 19_990)} Schluss`.trim();
    const taken = await offer(cookie, patient.id, content);
    assert.ok(taken.text.endsWith(content));
    const filler = `${'Übung für Rücken '.repeat(2000).slice(0, LINE_TEXT_MAX - 10)} Ende`;
    const lines = [taken, ...Array.from({ length: 39 }, () => line({ text: filler }))];
    const body = invoiceBody(patient.id, lines);
    assert.ok(Buffer.byteLength(JSON.stringify(body)) > 1024 * 1024);
    const check = (pdf: Buffer) => {
      const text = pdfPlainText(pdf);
      assert.match(text, /Schluss/);
      assert.equal(text.split('Ende').length - 1, 39);
      assert.match(text, /Seite 100/);
    };
    check(await preview(cookie, body));
    const invoice = await issue(cookie, body);
    assert.deepEqual(
      invoice.lines.map((item) => item.text),
      lines.map((item) => item.text),
    );
    check((await archived(invoice.id)).pdf);
    const storno = await cancel(cookie, invoice.id);
    assert.equal(storno.lines[39]?.text, filler);
    check((await archived(storno.id)).pdf);

    const tooLong = invoiceBody(patient.id, [line({ text: 'a'.repeat(LINE_TEXT_MAX + 1) })]);
    assert.equal((await send('/api/invoices', cookie, 'POST', tooLong, base)).status, 422);
  });

  it('behandelt früher ausgestellte Positionen auch im Storno als reinen Text', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Ida Alt', 'ida.alt@praxis.test');
    const text = '# Alt **kein** Fett';
    const invoice = await issue(cookie, invoiceBody(patient.id, [line({ text })]));
    await prisma.invoiceLine.updateMany({
      where: { invoiceId: invoice.id },
      data: { textMarkdown: false },
    });
    const storno = await cancel(cookie, invoice.id);
    for (const id of [invoice.id, storno.id]) {
      const detail = await read<InvoiceDetail>(`/api/invoices/${id}`, cookie);
      assert.equal(detail.lines[0]?.text, text);
      assert.equal(detail.lines[0]?.textMarkdown, false);
    }
    const stored = await archived(storno.id);
    assert.deepEqual(stored.labels, [text]);
    assert.ok(pdfPlainText(stored.pdf).includes(text));
  });
});

describe('Summe und Versandstatus', { concurrency: 1 }, () => {
  it('summiert alle Treffer ohne Stornierungen', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Ida Summe', 'ida.summe@praxis.test');
    const list = (filter = '') =>
      read<InvoiceListResponse>(`/api/invoices?patientId=${patient.id}${filter}`, cookie);
    const empty = await list();
    assert.equal(empty.sumAmount, '0.00');
    assert.equal(empty.excludedCount, 0);

    await issue(cookie, invoiceBody(patient.id, [line({ unitPrice: '0.10' })]));
    const paid = await issue(cookie, invoiceBody(patient.id, [line({ unitPrice: '0.20' })]));
    await cancel(cookie, (await issue(cookie, invoiceBody(patient.id))).id);
    const all = await list();
    assert.equal(all.total, 4);
    assert.equal(all.sumAmount, '0.30');
    assert.equal(all.excludedCount, 2);
    assert.equal((await list('&page=2')).sumAmount, '0.30');
    assert.equal((await list('&payment=open')).sumAmount, '0.30');
    assert.equal((await list('&payment=cancelled')).sumAmount, '0.00');

    await send(`/api/invoices/${paid.id}/payment`, cookie, 'PATCH', { status: 'paid' });
    assert.equal((await list('&reminder=open')).sumAmount, '0.10');
    assert.equal((await list('&reminder=done')).sumAmount, '0.20');
    assert.equal((await list('&reminder=done&payment=open')).total, 0);
    const stored = await read<InvoiceDetail>(`/api/invoices/${paid.id}`, cookie);
    assert.equal(stored.reminderStatus, 'open');
  });

  it('sortiert nach Nummer, Datum und Betrag', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Ole Ordnung', 'ole.ordnung@praxis.test');
    const make = (unitPrice: string) =>
      issue(cookie, { ...invoiceBody(patient.id, [line({ unitPrice })]), send: false });
    const a = await make('90.00');
    const b = await make('100.00');
    const c = await make('20.00');
    const set = (id: number, number: string, day: string) =>
      prisma.invoice.update({ where: { id }, data: { number, issuedOn: new Date(day) } });
    await set(a.id, 'S-10', '2026-01-03');
    await set(b.id, 'S-9', '2026-01-01');
    await set(c.id, 'S-11', '2026-01-02');
    const ids = async (query: string) =>
      (
        await read<InvoiceListResponse>(`/api/invoices?patientId=${patient.id}&${query}`, cookie)
      ).items.map((item) => item.id);
    assert.deepEqual(await ids(''), [a.id, c.id, b.id]);
    assert.deepEqual(await ids('sort=date&dir=asc'), [b.id, c.id, a.id]);
    assert.deepEqual(await ids('sort=number&dir=asc'), [b.id, a.id, c.id]);
    assert.deepEqual(await ids('sort=number&dir=desc'), [c.id, a.id, b.id]);
    assert.deepEqual(await ids('sort=amount&dir=asc'), [c.id, a.id, b.id]);
    assert.deepEqual(await ids('sort=amount&dir=desc'), [b.id, a.id, c.id]);
    assert.equal((await send('/api/invoices?sort=title', cookie, 'GET')).status, 400);
  });

  it('nennt den letzten Versand aus dem Verlauf', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Jan Verlauf', 'jan.verlauf@praxis.test');
    const invoice = await issue(cookie, invoiceBody(patient.id));
    assert.ok(invoice.lastSentAt);
    const storno = await cancel(cookie, invoice.id);
    assert.equal(storno.lastSentAt, null);
    const sent = await send(`/api/invoices/${storno.id}/resend`, cookie, 'POST', undefined, base);
    assert.ok(((await sent.json()) as InvoiceDetail).lastSentAt);
    const other = await issue(cookie, invoiceBody(patient.id));
    assert.ok((await cancel(cookie, other.id, { send: true })).lastSentAt);
  });
});

describe('Ausstellung ohne Versand', { concurrency: 1 }, () => {
  it('braucht kein SMTP und lässt sich später versenden', async () => {
    const cookie = await adminCookie();
    await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: false });
    const patient = await createPatient(cookie, 'Kai Ohne', 'kai.ohne@praxis.test');
    const session = await createSession(cookie, patient.id);
    const body = invoiceBody(patient.id, [
      line({ unit: 'Sitzung', sessionNoteId: session.id, billingMode: 'flat' }),
    ]);
    const smtp = await prisma.smtpSettings.findFirstOrThrow();
    await prisma.smtpSettings.deleteMany();
    sink.messages.length = 0;
    let invoice: InvoiceDetail;
    try {
      for (const wanted of [body, { ...body, send: true }]) {
        assert.equal((await send('/api/invoices', cookie, 'POST', wanted, base)).status, 422);
      }
      assert.equal((await send('/api/invoices/preview', cookie, 'POST', body, base)).status, 200);
      invoice = await issue(cookie, { ...body, send: false });
    } finally {
      await prisma.smtpSettings.create({ data: smtp });
    }
    assert.equal(sink.messages.length, 0);
    assert.equal(invoice.lastSentAt, null);
    assert.equal(invoice.recipientEmail, 'kai.ohne@praxis.test');
    const row = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    const pdf = readFileSync(row.pdfPath);
    assert.equal(pdf.subarray(0, 5).toString('latin1'), '%PDF-');
    assert.match(readFileSync(row.yamlPath, 'utf8'), /kai\.ohne@praxis\.test/);
    const stored = await prisma.sessionNote.findUniqueOrThrow({ where: { id: session.id } });
    assert.equal(stored.billingStatus, 'billed');

    await prisma.patient.update({
      where: { id: patient.id },
      data: { email: 'kai.neu@praxis.test' },
    });
    const later = await send(`/api/invoices/${invoice.id}/resend`, cookie, 'POST', undefined, base);
    assert.equal(later.status, 200, await later.clone().text());
    const sent = (await later.json()) as InvoiceDetail;
    assert.ok(sent.lastSentAt);
    assert.equal(sent.recipientEmail, 'kai.neu@praxis.test');
    assert.equal(sent.number, invoice.number);
    assert.deepEqual(readFileSync(row.pdfPath), pdf);
    assert.equal(sink.messages.length, 1);
    assert.ok((sink.messages[0] ?? '').includes(invoice.downloadPath));
  });

  it('verlangt weiterhin eine gültige E-Mail-Adresse', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Lea Leer', 'lea.leer@praxis.test');
    const invoice = await issue(cookie, { ...invoiceBody(patient.id), send: true });
    assert.ok(invoice.lastSentAt);
    const invalid = await send(
      '/api/invoices',
      cookie,
      'POST',
      { ...invoiceBody(patient.id), send: 'nein' },
      base,
    );
    assert.equal(invalid.status, 400);
    await prisma.patient.update({ where: { id: patient.id }, data: { email: '' } });
    const rejected = await send(
      '/api/invoices',
      cookie,
      'POST',
      { ...invoiceBody(patient.id), send: false },
      base,
    );
    assert.equal(rejected.status, 422);
    const detail = await read<InvoiceDetail>(`/api/invoices/${invoice.id}`, cookie);
    assert.equal(detail.recipientEmail, null);
  });
});

function line(values: Record<string, unknown>) {
  return {
    text: 'Heilbehandlung',
    quantity: '1',
    unit: 'Stück',
    unitPrice: '80.00',
    vat: false,
    sessionNoteId: null,
    ...values,
  };
}

async function read<T>(path: string, cookie: string): Promise<T> {
  const response = await send(path, cookie, 'GET');
  assert.equal(response.status, 200, await response.clone().text());
  return (await response.json()) as T;
}

async function issue(cookie: string, body: unknown): Promise<InvoiceDetail> {
  const response = await send('/api/invoices', cookie, 'POST', body, base);
  assert.equal(response.status, 201, await response.clone().text());
  return (await response.json()) as InvoiceDetail;
}

async function cancel(
  cookie: string,
  id: number,
  body: { reason?: string; send?: boolean } = {},
): Promise<InvoiceDetail> {
  const response = await send(`/api/invoices/${id}/cancel`, cookie, 'POST', body, base);
  assert.equal(response.status, 201, await response.clone().text());
  return (await response.json()) as InvoiceDetail;
}

async function createSession(cookie: string, patientId: number): Promise<SessionRecord> {
  const response = await send(`/api/patients/${patientId}/sessions`, cookie, 'POST', {
    date: '2026-06-01',
    durationMinutes: 50,
    content: 'Wärmflasche und Ruhe',
  });
  assert.equal(response.status, 201);
  return (await response.json()) as SessionRecord;
}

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
