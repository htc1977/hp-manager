import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import {
  nextBerlinDay,
  startOfBerlinDay,
  todayInBerlin,
  type InvoiceListResponse,
  type TodayOverview,
  zonedInstant,
  type ConsentRecord,
  type DeletionProtocolItem,
  type PatientDetail,
  type PatientRecord,
  type PurgeResult,
  type RoleItem,
  type StatisticsReport,
} from '@hp/shared';
import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { SESSION_COOKIE } from '../auth/session.middleware';
import { loadConfig } from '../config/load-config';
import { createApplication } from '../create-application';
import { databaseUrl } from '../prisma/database-url';
import { prepareDatabase } from '../prisma/prepare-database';
import { addCalendarDays } from './privacy-rules';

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
  scratch = mkdtempSync(join(tmpdir(), 'hp-privacy-'));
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
  database: hp_privacy_test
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

describe('Statistik, Einwilligung, Audit und Löschung', () => {
  it('rechnet Umsatz, offene Rechnungen, Auslastung und Behandlungen', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Nora Summe', 'nora.summe@praxis.test');
    const today = todayInBerlin();
    const year = Number(today.slice(0, 4));
    await prisma.invoice.create({
      data: invoiceRow(patient.id, 'RE-2099-0001', year, 3, 15, '80.00', 'open'),
    });
    await prisma.invoice.create({
      data: invoiceRow(patient.id, 'RE-2099-0002', year, 3, 16, '20.00', 'done'),
    });
    await prisma.invoice.create({
      data: invoiceRow(patient.id, 'RE-2098-0001', year - 1, 6, 2, '50.00', 'open'),
    });
    const start = zonedInstant(
      { year, month: 6, day: 15, hour: 10, minute: 0, second: 0 },
      'Europe/Berlin',
    );
    assert.ok(start);
    await prisma.appointment.create({
      data: appointmentRow(patient.id, 'Akupunktur', start, 60),
    });
    await prisma.appointment.create({
      data: appointmentRow(patient.id, 'akupunktur', start, 30),
    });
    await prisma.appointment.create({
      data: appointmentRow(patient.id, 'Osteopathie', start, 45),
    });
    await prisma.appointment.create({
      data: {
        ...appointmentRow(patient.id, 'Ignorieren', start, 90),
        status: 'externally_deleted',
      },
    });

    const current = (await (
      await fetch(`${base}/api/statistics`, { headers: { cookie: pair(cookie) } })
    ).json()) as StatisticsReport;
    assert.equal(current.year, year);
    assert.equal(current.revenueYear, '100.00');
    assert.equal(current.revenueTotal, '150.00');
    assert.equal(current.openInvoices, 2);
    assert.equal(current.openAmount, '130.00');
    assert.equal(current.months.length, 12);
    assert.equal(current.months[2]?.revenue, '100.00');
    assert.equal(current.months[0]?.revenue, '0.00');
    assert.ok(current.utilizationPercent > 0);
    assert.ok((current.months[5]?.utilizationPercent ?? 0) > 0);
    assert.equal(
      current.months
        .filter((month) => month.month !== 6)
        .every((month) => month.utilizationPercent === 0),
      true,
    );
    assert.equal(current.treatments[0]?.title, 'Akupunktur');
    assert.equal(current.treatments[0]?.count, 2);
    assert.equal(current.treatments[1]?.title, 'Osteopathie');
    assert.equal(
      current.treatments.some((item) => item.title === 'Ignorieren'),
      false,
    );

    const previous = (await (
      await fetch(`${base}/api/statistics?year=${year - 1}`, { headers: { cookie: pair(cookie) } })
    ).json()) as StatisticsReport;
    assert.equal(previous.revenueYear, '50.00');
    assert.equal(previous.revenueTotal, '150.00');
    assert.equal(previous.openInvoices, 2);
    assert.equal(previous.treatments.length, 0);
    assert.equal(previous.months[5]?.revenue, '50.00');

    const rejected = await fetch(`${base}/api/statistics?year=jahr`, {
      headers: { cookie: pair(cookie) },
    });
    assert.equal(rejected.status, 400);
  });

  it('liefert die heutigen Termine und offenen Punkte', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Theo Heute', 'theo.heute@praxis.test');
    const get = async <T>(url: string) =>
      (await (await fetch(`${base}${url}`, { headers: { cookie: pair(cookie) } })).json()) as T;
    const today = todayInBerlin();
    const from = startOfBerlinDay(today)!.getTime();
    const until = nextBerlinDay(today)!.getTime();
    const add = (title: string, at: number, status = 'confirmed') =>
      prisma.appointment.create({
        data: { ...appointmentRow(patient.id, title, new Date(at), 30), status },
      });
    const before = await get<TodayOverview>('/api/statistics/today');
    const late = await add('Spät', until - 60_000, 'externally_changed');
    const early = await add('Früh', from);
    await add('Abgesagt', from + 3_600_000, 'cancelled');
    await add('Gelöscht', from + 3_600_000, 'externally_deleted');
    await add('Gestern', from - 60_000);
    await add('Morgen', until);
    await prisma.appointmentTask.create({
      data: { appointmentId: late.id, kind: 'moved', message: 'Verschoben', createdAt: new Date() },
    });

    const day = await get<TodayOverview>('/api/statistics/today');
    assert.equal(day.date, today);
    const mine = day.appointments.filter((item) => item.patientId === patient.id);
    assert.deepEqual(
      mine.map((item) => [item.id, item.patientName, item.changed]),
      [
        [early.id, 'Theo Heute', false],
        [late.id, 'Theo Heute', true],
      ],
    );
    assert.equal(day.openTasks, before.openTasks + 1);
    const open = await get<InvoiceListResponse>('/api/invoices?payment=open');
    assert.ok(open.total > 0);
    assert.equal(day.openInvoices, open.total);
    assert.equal((await fetch(`${base}/api/statistics/today`)).status, 401);
    await prisma.appointmentTask.deleteMany({ where: { appointmentId: late.id } });
    await prisma.appointment.deleteMany({ where: { patientId: patient.id } });
  });

  it('speichert eine Einwilligung mit Zeitpunkt und zeigt die Änderung im Audit', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Mara Feld', 'mara.feld@praxis.test');
    const before = Date.now();
    const created = await send(`/api/patients/${patient.id}/consents`, cookie, 'POST', {
      subject: 'Datenschutzinformation',
      version: '1.2',
      decision: 'granted',
    });
    assert.equal(created.status, 201, await created.clone().text());
    const consent = (await created.json()) as ConsentRecord;
    const recorded = Date.parse(consent.recordedAt);
    assert.equal(Number.isNaN(recorded), false);
    assert.ok(recorded >= before - 1000);
    assert.ok(recorded <= Date.now() + 1000);
    assert.equal(consent.version, '1.2');
    assert.equal(consent.actor, 'Verwaltung');

    const list = (await (
      await fetch(`${base}/api/patients/${patient.id}/consents`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as ConsentRecord[];
    assert.equal(list[0]?.subject, 'Datenschutzinformation');
    assert.equal(list[0]?.decision, 'granted');

    const renamed = await send(
      `/api/patients/${patient.id}`,
      cookie,
      'PATCH',
      patientBody({
        name: 'Mara Feld-Neu',
        email: 'mara.feld@praxis.test',
      }),
    );
    assert.equal(renamed.status, 200);
    const detail = (await (
      await fetch(`${base}/api/patients/${patient.id}`, { headers: { cookie: pair(cookie) } })
    ).json()) as PatientDetail;
    const change = detail.audit.find((event) => event.after?.name === 'Mara Feld-Neu');
    assert.ok(change);
    assert.equal(change.kind, 'change');
    assert.equal(change.actor, 'Verwaltung');
    assert.equal(
      detail.audit.some((event) => event.kind === 'access'),
      true,
    );
  });

  it('löscht eine Einwilligung nach Berechtigung und schreibt ein AuditEvent', async () => {
    const cookie = await adminCookie();
    const roles = (await (
      await fetch(`${base}/api/roles`, { headers: { cookie: pair(cookie) } })
    ).json()) as RoleItem[];
    const assistant = roles.find((role) => role.key === 'assistent');
    const practitioner = roles.find((role) => role.key === 'heilpraktiker');
    assert.ok(assistant && practitioner);
    assert.equal(
      (
        await send('/api/users', cookie, 'POST', {
          username: 'assistenz-einwilligung',
          displayName: 'Assistenz',
          email: 'assistenz.einwilligung@praxis.test',
          password,
          passwordRepeat: password,
          roleId: assistant.id,
        })
      ).status,
      201,
    );
    assert.equal(
      (
        await send('/api/users', cookie, 'POST', {
          username: 'praxis-einwilligung',
          displayName: 'Heilpraktikerin',
          email: 'praxis.einwilligung@praxis.test',
          password,
          passwordRepeat: password,
          roleId: practitioner.id,
        })
      ).status,
      201,
    );
    const assistantCookie = await login('assistenz-einwilligung');
    const practitionerCookie = await login('praxis-einwilligung');
    const patient = await createPatient(cookie, 'Lea Wille', 'lea.wille@praxis.test');
    const created = await send(`/api/patients/${patient.id}/consents`, cookie, 'POST', {
      subject: 'Datenverarbeitung',
      version: '2.0',
      decision: 'granted',
    });
    assert.equal(created.status, 201, await created.clone().text());
    const consent = (await created.json()) as ConsentRecord;

    const denied = await send(
      `/api/patients/${patient.id}/consents/${consent.id}`,
      assistantCookie,
      'DELETE',
    );
    assert.equal(denied.status, 403);
    const stillThere = (await (
      await fetch(`${base}/api/patients/${patient.id}/consents`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as ConsentRecord[];
    assert.equal(
      stillThere.some((row) => row.id === consent.id),
      true,
    );

    const removed = await send(
      `/api/patients/${patient.id}/consents/${consent.id}`,
      practitionerCookie,
      'DELETE',
    );
    assert.equal(removed.status, 204, await removed.clone().text());
    const after = (await (
      await fetch(`${base}/api/patients/${patient.id}/consents`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as ConsentRecord[];
    assert.equal(
      after.some((row) => row.id === consent.id),
      false,
    );
    const deleted = await prisma.auditEvent.findMany({
      where: { entityType: 'patient_consent', entityId: String(consent.id) },
      orderBy: { id: 'desc' },
    });
    const last = deleted[0];
    assert.ok(last);
    assert.equal(last.actor, 'Heilpraktikerin');
    assert.equal(last.after, null);
    assert.equal((last.before as { subject?: string } | null)?.subject, 'Datenverarbeitung');
  });

  it('entfernt nach der Frist und behält das Protokoll', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Ida Lösch', 'ida.loesch@praxis.test');
    const kept = await createPatient(cookie, 'Ole Bleibt', 'ole.bleibt@praxis.test');
    const session = await send(`/api/patients/${patient.id}/sessions`, cookie, 'POST', {
      date: '2026-03-11',
      durationMinutes: 40,
      startsAt: null,
      endsAt: null,
      content: 'Verlauf vor der Löschung',
    });
    assert.equal(session.status, 201, await session.clone().text());
    const folder = join(scratch, 'documents', String(patient.id));
    mkdirSync(folder, { recursive: true });
    const file = join(folder, 'note.pdf');
    writeFileSync(file, 'pdf');
    await prisma.patientDocument.create({
      data: {
        patientId: patient.id,
        title: 'Befund',
        fileName: 'note.pdf',
        mimeType: 'application/pdf',
        storagePath: file,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    });

    const marked = await send(`/api/patients/${patient.id}/deletion`, cookie, 'POST');
    assert.equal(marked.status, 200, await marked.clone().text());
    const detail = (await (
      await fetch(`${base}/api/patients/${patient.id}`, { headers: { cookie: pair(cookie) } })
    ).json()) as PatientDetail;
    assert.equal(detail.active, false);
    assert.equal(detail.deletion?.purgeAfter, addCalendarDays(todayInBerlin(), 3650));
    assert.equal(detail.deletion?.requestedBy, 'Verwaltung');
    assert.equal(
      detail.audit.some((event) => event.kind === 'deletion_requested'),
      true,
    );

    const blocked = await send(`/api/patients/${patient.id}/sessions`, cookie, 'POST', {
      date: '2026-03-12',
      durationMinutes: 20,
      startsAt: null,
      endsAt: null,
      content: 'darf nicht',
    });
    assert.equal(blocked.status, 422);

    const early = (await (await send('/api/privacy/purge', cookie, 'POST')).json()) as PurgeResult;
    assert.equal(early.purged, 0);
    assert.ok(await prisma.patient.findUnique({ where: { id: patient.id } }));

    const yesterday = addCalendarDays(todayInBerlin(), -1);
    await prisma.patient.update({
      where: { id: patient.id },
      data: { purgeAfter: new Date(`${yesterday}T00:00:00.000Z`) },
    });
    await send(`/api/patients/${kept.id}/deletion`, cookie, 'POST');
    const run = (await (await send('/api/privacy/purge', cookie, 'POST')).json()) as PurgeResult;
    assert.equal(run.purged, 1);
    assert.equal(await prisma.patient.findUnique({ where: { id: patient.id } }), null);
    assert.ok(await prisma.patient.findUnique({ where: { id: kept.id } }));
    assert.equal(existsSync(file), false);

    const protocols = (await (
      await fetch(`${base}/api/privacy/protocols`, { headers: { cookie: pair(cookie) } })
    ).json()) as DeletionProtocolItem[];
    const protocol = protocols.find((row) => row.patientId === patient.id);
    assert.ok(protocol);
    assert.equal(protocol.sessions, 1);
    assert.equal(protocol.documents, 1);
    assert.equal(protocol.actor, 'Verwaltung');
    const text = JSON.stringify(protocol);
    assert.equal(text.includes('Ida'), false);
    assert.equal(text.includes('ida.loesch'), false);

    const again = (await (await send('/api/privacy/purge', cookie, 'POST')).json()) as PurgeResult;
    assert.equal(again.purged, 0);
    const after = (await (
      await fetch(`${base}/api/privacy/protocols`, { headers: { cookie: pair(cookie) } })
    ).json()) as DeletionProtocolItem[];
    assert.equal(after.filter((row) => row.patientId === patient.id).length, 1);
  });

  it('verwehrt dem Assistenten Rechnung und Löschung und dem Heilpraktiker die Administration', async () => {
    const cookie = await adminCookie();
    const roles = (await (
      await fetch(`${base}/api/roles`, { headers: { cookie: pair(cookie) } })
    ).json()) as RoleItem[];
    const assistant = roles.find((role) => role.key === 'assistent');
    const practitioner = roles.find((role) => role.key === 'heilpraktiker');
    assert.ok(assistant && practitioner);
    assert.equal(
      (
        await send('/api/users', cookie, 'POST', {
          username: 'assistenz',
          displayName: 'Assistenz',
          email: 'assistenz@praxis.test',
          password,
          passwordRepeat: password,
          roleId: assistant.id,
        })
      ).status,
      201,
    );
    assert.equal(
      (
        await send('/api/users', cookie, 'POST', {
          username: 'praxis',
          displayName: 'Heilpraktikerin',
          email: 'praxis@praxis.test',
          password,
          passwordRepeat: password,
          roleId: practitioner.id,
        })
      ).status,
      201,
    );
    const assistantCookie = await login('assistenz');
    const practitionerCookie = await login('praxis');
    const patient = await createPatient(cookie, 'Tom Grenze', 'tom.grenze@praxis.test');

    const invoice = await send('/api/invoices', assistantCookie, 'POST', { patientId: patient.id });
    assert.equal(invoice.status, 403);
    const deletion = await send(`/api/patients/${patient.id}/deletion`, assistantCookie, 'POST');
    assert.equal(deletion.status, 403);
    const purge = await send('/api/privacy/purge', assistantCookie, 'POST');
    assert.equal(purge.status, 403);
    const settings = await send('/api/admin/privacy-settings', assistantCookie, 'PUT', {
      retentionDays: 10,
      weeklyCapacityMinutes: 2400,
    });
    assert.equal(settings.status, 403);
    const stats = await fetch(`${base}/api/statistics`, {
      headers: { cookie: pair(assistantCookie) },
    });
    assert.equal(stats.status, 200);

    const forbiddenSettings = await send('/api/admin/privacy-settings', practitionerCookie, 'PUT', {
      retentionDays: 10,
      weeklyCapacityMinutes: 2400,
    });
    assert.equal(forbiddenSettings.status, 403);
    const allowed = await send(`/api/patients/${patient.id}/deletion`, practitionerCookie, 'POST');
    assert.equal(allowed.status, 200, await allowed.clone().text());
  });
});

function invoiceRow(
  patientId: number,
  number: string,
  year: number,
  month: number,
  day: number,
  gross: string,
  reminderStatus: string,
) {
  return {
    patientId,
    number,
    sequence: Number(number.slice(-4)),
    issuedOn: new Date(Date.UTC(year, month - 1, day)),
    dueOn: new Date(Date.UTC(year, month - 1, day)),
    title: 'Behandlung',
    reminderStatus,
    paymentStatus: reminderStatus === 'done' ? 'paid' : 'open',
    exemptNet: gross,
    taxableNet: '0.00',
    vatAmount: '0.00',
    grossAmount: gross,
    smallBusiness: false,
    parties: {},
    pdfPath: join(scratch, 'invoices', `${number}.pdf`),
    yamlPath: join(scratch, 'invoices', `${number}.yaml`),
    downloadToken: randomUUID(),
    createdAt: new Date(),
  };
}

function appointmentRow(patientId: number, title: string, start: Date, minutes: number) {
  return {
    patientId,
    title,
    startsAt: start,
    endsAt: new Date(start.getTime() + minutes * 60_000),
    uid: randomUUID(),
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

function patientBody(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    name: 'Anna Berger',
    salutation: 'Frau',
    street: 'Lindenweg',
    houseNumber: '4',
    postalCode: '10115',
    city: 'Berlin',
    email: 'anna.berger@praxis.test',
    phone: '030123456',
    birthDate: '1984-03-12',
    gender: 'weiblich',
    notes: '',
    ...overrides,
  };
}

async function createPatient(cookie: string, name: string, email: string): Promise<PatientRecord> {
  const response = await send('/api/patients', cookie, 'POST', patientBody({ name, email }));
  assert.equal(response.status, 201, await response.clone().text());
  return (await response.json()) as PatientRecord;
}

function provisionDatabase(): void {
  const sql = [
    "CREATE USER IF NOT EXISTS 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    "ALTER USER 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    'DROP DATABASE IF EXISTS hp_privacy_test',
    'CREATE DATABASE hp_privacy_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci',
    "GRANT ALL PRIVILEGES ON hp_privacy_test.* TO 'hp'@'127.0.0.1'",
    'FLUSH PRIVILEGES',
  ].join('; ');
  execFileSync('sudo', ['mysql', '--socket=/var/run/mysqld/mysqld.sock', '-e', sql], {
    stdio: 'inherit',
  });
}

async function adminCookie(): Promise<string> {
  return login('admin');
}

async function login(username: string): Promise<string> {
  const response = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  assert.equal(response.status, 200, await response.clone().text());
  const cookie = setCookies(response).find((line) => line.startsWith(`${SESSION_COOKIE}=`));
  assert.ok(cookie);
  return cookie;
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
