import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import type {
  AppointmentCalendarResponse,
  AppointmentListResponse,
  AppointmentRecord,
  AppointmentTaskListResponse,
  CaldavJobOverview,
  CaldavSettingsView,
  CaldavTestResult,
  PatientDetail,
  PatientRecord,
  SyncRunView,
} from '@hp/shared';
import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { SESSION_COOKIE } from '../auth/session.middleware';
import { eventHref } from '../caldav/caldav-client';
import { CaldavCronService } from '../caldav/cron.service';
import { loadConfig } from '../config/load-config';
import { createApplication } from '../create-application';
import { databaseUrl } from '../prisma/database-url';
import { prepareDatabase } from '../prisma/prepare-database';

const password = 'korr3ktes-passwort';
const dbPassword = 'hp-local-dev';
const calendarUser = 'calendar-user';
const calendarPassword = 'geheim-kalender';
const originals = {
  config: process.env.HP_CONFIG_PATH,
  web: process.env.HP_WEB_ROOT,
  tz: process.env.TZ,
};

type StoredEvent = { etag: string; body: string; lastModified: string };

let app: INestApplication;
let base: string;
let scratch: string;
let prisma: PrismaClient;
let calendarUrl = '';
let calendarServer: ReturnType<typeof createServer>;
const objects = new Map<string, StoredEvent>();
let etagCounter = 1;

before(async () => {
  provisionDatabase();
  calendarUrl = await listenCalendar();
  scratch = mkdtempSync(join(tmpdir(), 'hp-appointments-'));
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
  database: hp_appointment_test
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
});

after(async () => {
  await prisma?.cronJob.updateMany({ data: { enabled: false } }).catch(() => undefined);
  await prisma?.$disconnect().catch(() => undefined);
  await app?.close();
  await new Promise<void>((resolve) => calendarServer?.close(() => resolve()));
  restore('HP_CONFIG_PATH', originals.config);
  restore('HP_WEB_ROOT', originals.web);
  restore('TZ', originals.tz);
  if (scratch) rmSync(scratch, { recursive: true, force: true });
});

describe('CalDAV-Termine', { concurrency: 1 }, () => {
  it('speichert den Kalender verschlüsselt und prüft die Verbindung ohne Klartext', async () => {
    const cookie = await adminCookie();
    const saved = await send('/api/admin/caldav', cookie, 'PUT', {
      calendarUrl,
      username: calendarUser,
      password: calendarPassword,
    });
    const raw = await saved.text();
    assert.equal(saved.status, 200, raw);
    assert.equal(raw.includes(calendarPassword), false);
    const view = JSON.parse(raw) as CaldavSettingsView;
    assert.equal(view.passwordSet, true);
    assert.equal(view.calendarUrl, calendarUrl);
    assert.equal('password' in view, false);

    const row = await prisma.caldavSettings.findUniqueOrThrow({ where: { singleton: 1 } });
    assert.notEqual(row.passwordCipher, calendarPassword);
    assert.match(row.passwordCipher, /^v1\./);
    const audit = await prisma.auditEvent.findFirst({
      where: { entityType: 'caldav_settings' },
      orderBy: { id: 'desc' },
    });
    assert.equal(JSON.stringify(audit).includes(calendarPassword), false);

    const tested = await send('/api/admin/caldav/test', cookie, 'POST');
    assert.equal(tested.status, 200, await tested.clone().text());
    const result = (await tested.json()) as CaldavTestResult;
    assert.equal(result.ok, true);
    assert.equal(result.displayName, 'Testkalender');
    assert.equal(JSON.stringify(result).includes(calendarPassword), false);

    const again = await send('/api/admin/caldav', cookie, 'GET');
    const againRaw = await again.text();
    assert.equal(againRaw.includes(calendarPassword), false);
    assert.equal((JSON.parse(againRaw) as CaldavSettingsView).passwordSet, true);
  });

  it('schreibt einen neuen Termin in den Kalender', async () => {
    const cookie = await adminCookie();
    await ensureCalendar(cookie);
    const patient = await createPatient(cookie, 'Mara Feld', 'mara.caldav@praxis.test');
    const created = await createAppointment(cookie, patient.id, 'Kontrolle');
    assert.equal(created.status, 'confirmed');
    assert.equal(created.pendingSync, false);
    assert.equal(created.startsAt, '2026-12-20T09:00:00.000Z');
    const stored = objects.get(pathOf(created.uid));
    assert.ok(stored);
    assert.match(stored.body, /DTSTART:20261220T090000Z/);
    assert.match(stored.body, new RegExp(`UID:${created.uid}`));

    const detail = (await (
      await fetch(`${base}/api/patients/${patient.id}`, { headers: { cookie: pair(cookie) } })
    ).json()) as PatientDetail;
    assert.equal(detail.indicators.nextAppointment, null);
  });

  it('liefert nächsten und letzten Termin und sortiert vergangene absteigend', async () => {
    const cookie = await adminCookie();
    await ensureCalendar(cookie);
    const patient = await createPatient(cookie, 'Ida Verlauf', 'ida.verlauf@praxis.test');
    const at = async (title: string, iso: string, status = 'confirmed') => {
      const created = await createAppointment(cookie, patient.id, title);
      const startsAt = new Date(iso);
      await prisma.appointment.update({
        where: { id: created.id },
        data: { startsAt, endsAt: new Date(startsAt.getTime() + 1_800_000), status },
      });
      return created.id;
    };
    const older = await at('Alt', '2020-01-10T09:00:00.000Z');
    const last = await at('Letzter', '2020-02-10T09:00:00.000Z');
    const cancelled = await at('Abgesagt', '2020-03-10T09:00:00.000Z', 'cancelled');
    const next = await at('Nächster', '2090-01-10T09:00:00.000Z');
    const later = await at('Später', '2090-02-10T09:00:00.000Z');
    const get = (url: string) => fetch(`${base}${url}`, { headers: { cookie: pair(cookie) } });
    const ids = async (query: string) =>
      (
        (await (
          await get(`/api/appointments?patientId=${patient.id}&${query}`)
        ).json()) as AppointmentListResponse
      ).items.map((item) => item.id);

    const { indicators } = (await (
      await get(`/api/patients/${patient.id}`)
    ).json()) as PatientDetail;
    assert.deepEqual(indicators.upcomingAppointment, {
      id: next,
      title: 'Nächster',
      startsAt: '2090-01-10T09:00:00.000Z',
    });
    assert.deepEqual(indicators.previousAppointment, {
      id: last,
      title: 'Letzter',
      startsAt: '2020-02-10T09:00:00.000Z',
    });
    assert.deepEqual(await ids(''), [next, later]);
    assert.deepEqual(await ids('upcoming=false&dir=desc&to=2020-12-31'), [cancelled, last, older]);
    assert.deepEqual(await ids('upcoming=false&dir=desc'), [later, next, cancelled, last, older]);
    assert.equal((await get('/api/appointments?dir=quer')).status, 400);
    await prisma.appointment.deleteMany({ where: { patientId: patient.id } });
  });

  it('liefert die Wochenansicht mit überlappenden Terminen ohne gelöschte', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Kalender Woche', 'kalender.woche@praxis.test');
    const created = await createAppointment(cookie, patient.id, 'Kalendertermin');
    const week = await fetch(`${base}/api/appointments/calendar?from=2026-12-14&to=2026-12-20`, {
      headers: { cookie: pair(cookie) },
    });
    const weekRaw = await week.text();
    assert.equal(week.status, 200, weekRaw);
    const body = JSON.parse(weekRaw) as AppointmentCalendarResponse;
    assert.equal(
      body.items.some((item) => item.id === created.id && item.title === 'Kalendertermin'),
      true,
    );

    const missing = await fetch(`${base}/api/appointments/calendar`, {
      headers: { cookie: pair(cookie) },
    });
    assert.equal(missing.status, 400);

    await prisma.appointment.update({
      where: { id: created.id },
      data: { status: 'externally_deleted' },
    });
    const afterDelete = (await (
      await fetch(`${base}/api/appointments/calendar?from=2026-12-14&to=2026-12-20`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as AppointmentCalendarResponse;
    assert.equal(
      afterDelete.items.some((item) => item.id === created.id),
      false,
    );
  });

  it('sagt einen bestätigten Termin ab und nimmt ihn aus dem Kalender', async () => {
    const cookie = await adminCookie();
    await ensureCalendar(cookie);
    const patient = await createPatient(cookie, 'Lina Absage', 'lina.absage@praxis.test');
    const created = await createAppointment(cookie, patient.id, 'Absagetermin');
    assert.ok(objects.get(pathOf(created.uid)));

    const auditCount = () =>
      prisma.auditEvent.count({
        where: { entityType: 'appointment', entityId: String(created.id) },
      });
    const unchanged = {
      patientId: patient.id,
      title: created.title,
      startsAt: created.startsAt,
      endsAt: created.endsAt,
      location: created.location,
      notes: created.notes,
    };
    const same = await send(`/api/appointments/${created.id}`, cookie, 'PATCH', unchanged);
    assert.equal(same.status, 200, await same.text());
    assert.equal(await auditCount(), 1);
    const changed = await send(`/api/appointments/${created.id}`, cookie, 'PATCH', {
      ...unchanged,
      notes: 'Geändert',
    });
    assert.equal(changed.status, 200, await changed.text());
    assert.equal(await auditCount(), 2);

    const cancelled = await send(`/api/appointments/${created.id}/cancel`, cookie, 'POST', {
      cancelledBy: 'patient',
      cancelReason: 'Patientin ist erkrankt',
    });
    const cancelledRaw = await cancelled.text();
    assert.equal(cancelled.status, 200, cancelledRaw);
    const body = JSON.parse(cancelledRaw) as AppointmentRecord;
    assert.equal(body.status, 'cancelled');
    assert.equal(body.cancelledBy, 'patient');
    assert.equal(body.cancelReason, 'Patientin ist erkrankt');
    assert.equal(objects.get(pathOf(created.uid)), undefined);

    const week = (await (
      await fetch(`${base}/api/appointments/calendar?from=2026-12-14&to=2026-12-20`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as AppointmentCalendarResponse;
    assert.equal(
      week.items.some((item) => item.id === created.id && item.status === 'cancelled'),
      true,
    );

    const again = await send(`/api/appointments/${created.id}/cancel`, cookie, 'POST', {
      cancelledBy: 'practice',
    });
    assert.equal(again.status, 422);

    const edit = await send(`/api/appointments/${created.id}`, cookie, 'PATCH', {
      patientId: patient.id,
      title: 'Geändert',
      startsAt: '2026-12-20T10:00',
      endsAt: '2026-12-20T10:45',
      location: 'Praxis',
      notes: '',
    });
    assert.equal(edit.status, 409);
  });

  it('setzt eine Verschiebung auf extern geändert und legt eine Aufgabe an', async () => {
    const cookie = await adminCookie();
    await ensureCalendar(cookie);
    const patient = await createPatient(cookie, 'Nils Berg', 'nils.caldav@praxis.test');
    const created = await createAppointment(cookie, patient.id, 'Erstgespräch');
    shift(created.uid, '20261220T100000Z', '20261220T104500Z');

    const run = await runJob(cookie);
    assert.equal(run.status, 'succeeded');
    assert.equal(run.externalCount >= 1, true);

    const appointment = await readAppointment(cookie, created.id);
    assert.equal(appointment.status, 'externally_changed');
    assert.equal(appointment.startsAt, '2026-12-20T09:00:00.000Z');
    assert.equal(appointment.proposedStartsAt, '2026-12-20T10:00:00.000Z');
    const tasks = await openTasks(cookie, created.id);
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0]?.kind, 'moved');

    const week = (await (
      await fetch(`${base}/api/appointments/calendar?from=2026-12-14&to=2026-12-21`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as AppointmentCalendarResponse;
    const shown = week.items.find((item) => item.id === created.id);
    assert.equal(shown?.startsAt, '2026-12-20T09:00:00.000Z');
    assert.equal(shown?.proposedStartsAt, '2026-12-20T10:00:00.000Z');
    assert.equal(shown?.status, 'externally_changed');
    assert.equal(
      week.external.some((item) => item.title === 'Erstgespräch'),
      false,
    );
  });

  it('übernimmt die Verschiebung und bestätigt den Termin', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Ida Strom', 'ida.caldav@praxis.test');
    const created = await createAppointment(cookie, patient.id, 'Nachsorge');
    shift(created.uid, '20261220T100000Z', '20261220T104500Z');
    await runJob(cookie);

    const accepted = await send(`/api/appointments/${created.id}/decision`, cookie, 'POST', {
      action: 'accept',
    });
    assert.equal(accepted.status, 200, await accepted.clone().text());
    const appointment = (await accepted.json()) as AppointmentRecord;
    assert.equal(appointment.status, 'confirmed');
    assert.equal(appointment.startsAt, '2026-12-20T10:00:00.000Z');
    assert.equal(appointment.endsAt, '2026-12-20T10:45:00.000Z');
    assert.equal(appointment.proposedStartsAt, null);
    assert.equal((await openTasks(cookie, created.id)).length, 0);
    assert.match(objects.get(pathOf(created.uid))?.body ?? '', /DTSTART:20261220T100000Z/);
  });

  it('lehnt die Verschiebung ab und behält die ursprüngliche Zeit', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Ole Kern', 'ole.caldav@praxis.test');
    const created = await createAppointment(cookie, patient.id, 'Befund');
    shift(created.uid, '20261220T110000Z', '20261220T114500Z');
    await runJob(cookie);

    const rejected = await send(`/api/appointments/${created.id}/decision`, cookie, 'POST', {
      action: 'reject',
    });
    assert.equal(rejected.status, 200, await rejected.clone().text());
    const appointment = (await rejected.json()) as AppointmentRecord;
    assert.equal(appointment.status, 'confirmed');
    assert.equal(appointment.startsAt, '2026-12-20T09:00:00.000Z');
    assert.equal(appointment.endsAt, '2026-12-20T09:45:00.000Z');
    assert.equal((await openTasks(cookie, created.id)).length, 0);
    assert.match(objects.get(pathOf(created.uid))?.body ?? '', /DTSTART:20261220T090000Z/);
  });

  it('passt eine Verschiebung manuell an und bestätigt den Termin', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Ria Vogt', 'ria.caldav@praxis.test');
    const created = await createAppointment(cookie, patient.id, 'Manuell');
    shift(created.uid, '20261220T110000Z', '20261220T114500Z');
    await runJob(cookie);

    const adjusted = await send(`/api/appointments/${created.id}/decision`, cookie, 'POST', {
      action: 'adjust',
      startsAt: '2026-12-20T12:15',
      endsAt: '2026-12-20T13:00',
    });
    assert.equal(adjusted.status, 200, await adjusted.clone().text());
    const appointment = (await adjusted.json()) as AppointmentRecord;
    assert.equal(appointment.status, 'confirmed');
    assert.equal(appointment.startsAt, '2026-12-20T11:15:00.000Z');
    assert.equal(appointment.endsAt, '2026-12-20T12:00:00.000Z');
    assert.equal((await openTasks(cookie, created.id)).length, 0);
    assert.match(objects.get(pathOf(created.uid))?.body ?? '', /DTSTART:20261220T111500Z/);
  });

  it('markiert einen gelöschten Kalendereintrag und erzeugt keine Erinnerungsaufgabe', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Thea Lund', 'thea.caldav@praxis.test');
    const created = await createAppointment(cookie, patient.id, 'Abschluss');
    objects.delete(pathOf(created.uid));
    await runJob(cookie);

    const appointment = await readAppointment(cookie, created.id);
    assert.equal(appointment.status, 'externally_deleted');
    const tasks = await prisma.appointmentTask.findMany({ where: { appointmentId: created.id } });
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0]?.kind, 'deleted');
    assert.equal(tasks.filter((task) => task.kind === 'reminder').length, 0);
    assert.match(tasks[0]?.message ?? '', /keine Erinnerung/);

    await runJob(cookie);
    const again = await prisma.appointmentTask.findMany({ where: { appointmentId: created.id } });
    assert.equal(again.length, 1);
    const reminders = await prisma.appointmentTask.count({ where: { kind: 'reminder' } });
    assert.equal(reminders, 0);

    const reactivated = await send(`/api/appointments/${created.id}/decision`, cookie, 'POST', {
      action: 'reactivate',
    });
    assert.equal(reactivated.status, 200, await reactivated.clone().text());
    const back = (await reactivated.json()) as AppointmentRecord;
    assert.equal(back.status, 'confirmed');
    assert.equal(back.pendingSync, false);
    assert.match(objects.get(pathOf(created.uid))?.body ?? '', /UID:/);
    assert.equal((await openTasks(cookie, created.id)).length, 0);
  });

  it('legt beim zweiten Lauf keine doppelten Termine oder Aufgaben an', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Pia Holm', 'pia.caldav@praxis.test');
    const created = await createAppointment(cookie, patient.id, 'Verlauf');
    const path = pathOf(created.uid);
    await runJob(cookie);
    await runJob(cookie);
    assert.equal(objects.has(path), true);
    assert.equal(await prisma.appointment.count({ where: { patientId: patient.id } }), 1);
    assert.equal(await prisma.appointmentTask.count({ where: { appointmentId: created.id } }), 0);

    shift(created.uid, '20261220T120000Z', '20261220T124500Z');
    await runJob(cookie);
    await runJob(cookie);
    assert.equal(await prisma.appointment.count({ where: { patientId: patient.id } }), 1);
    assert.equal(
      await prisma.appointmentTask.count({ where: { appointmentId: created.id, status: 'open' } }),
      1,
    );
  });

  it('startet den Abgleich manuell, auch wenn der Zeitplan aus ist', async () => {
    const cookie = await adminCookie();
    await ensureCalendar(cookie);
    const disabled = await send('/api/admin/caldav/job', cookie, 'PATCH', { enabled: false });
    assert.equal(disabled.status, 200, await disabled.clone().text());

    const run = await runJob(cookie);
    assert.equal(run.trigger, 'manual');
    assert.equal(run.status === 'succeeded' || run.status === 'succeeded_with_warnings', true);
    assert.match(run.protocol ?? '', /Abgleich abgeschlossen/);

    const overview = (await (
      await fetch(`${base}/api/admin/caldav/job`, { headers: { cookie: pair(cookie) } })
    ).json()) as CaldavJobOverview;
    assert.equal(overview.job.enabled, false);

    const cron = app.get(CaldavCronService);
    const before = await prisma.syncRun.count({ where: { trigger: 'schedule' } });
    await cron.tick(new Date('2026-12-20T09:07:00.000Z'));
    assert.equal(await prisma.syncRun.count({ where: { trigger: 'schedule' } }), before);

    await send('/api/admin/caldav/job', cookie, 'PATCH', { enabled: true });
    await cron.tick(new Date('2026-12-20T09:16:00.000Z'));
    const scheduled = await prisma.syncRun.count({ where: { trigger: 'schedule' } });
    assert.equal(scheduled, before + 1);
    await cron.tick(new Date('2026-12-20T09:20:00.000Z'));
    assert.equal(await prisma.syncRun.count({ where: { trigger: 'schedule' } }), scheduled);
    await send('/api/admin/caldav/job', cookie, 'PATCH', { enabled: false });
    await cron.tick(new Date('2026-12-20T09:31:00.000Z'));
    assert.equal(await prisma.syncRun.count({ where: { trigger: 'schedule' } }), scheduled);
  });

  it('verlangt eine Anmeldung', async () => {
    const response = await fetch(`${base}/api/appointments`);
    assert.equal(response.status, 401);
  });
});

function listenCalendar(): Promise<string> {
  calendarServer = createServer((request, response) => {
    void handleCalendar(request, response);
  });
  return new Promise((resolve) => {
    calendarServer.listen(0, '127.0.0.1', () => {
      const address = calendarServer.address();
      if (!address || typeof address === 'string') throw new Error('Kalender hat keinen Port');
      resolve(`http://127.0.0.1:${address.port}/calendars/praxis/`);
    });
  });
}

async function handleCalendar(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const expected = `Basic ${Buffer.from(`${calendarUser}:${calendarPassword}`).toString('base64')}`;
  if (request.headers.authorization !== expected) {
    response.writeHead(401);
    response.end();
    return;
  }
  const path = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
  if (request.method === 'PROPFIND') {
    response.writeHead(207, { 'Content-Type': 'application/xml; charset=utf-8' });
    response.end(`<?xml version="1.0" encoding="utf-8"?>
<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  <d:response>
    <d:href>${path}</d:href>
    <d:propstat>
      <d:prop>
        <d:displayname>Testkalender</d:displayname>
        <d:resourcetype><d:collection/><c:calendar/></d:resourcetype>
      </d:prop>
      <d:status>HTTP/1.1 200 OK</d:status>
    </d:propstat>
  </d:response>
</d:multistatus>`);
    return;
  }
  if (request.method === 'GET') {
    const stored = objects.get(path);
    if (!stored) {
      response.writeHead(404);
      response.end();
      return;
    }
    response.writeHead(200, {
      'Content-Type': 'text/calendar; charset=utf-8',
      ETag: stored.etag,
      'Last-Modified': stored.lastModified,
    });
    response.end(stored.body);
    return;
  }
  if (request.method === 'PUT') {
    const current = objects.get(path);
    const ifMatch = request.headers['if-match'];
    if (typeof ifMatch === 'string' && current && ifMatch !== current.etag) {
      response.writeHead(412);
      response.end();
      return;
    }
    const body = await readBody(request);
    const stored = {
      etag: `"e${etagCounter++}"`,
      body,
      lastModified: new Date().toUTCString(),
    };
    objects.set(path, stored);
    response.writeHead(current ? 204 : 201, {
      ETag: stored.etag,
      'Last-Modified': stored.lastModified,
    });
    response.end();
    return;
  }
  if (request.method === 'REPORT') {
    const body = await readBody(request);
    const uidMatch = /<c:text-match[^>]*>([^<]*)<\/c:text-match>/i.exec(body)?.[1];
    const responses = [...objects.entries()]
      .filter(([, stored]) => !uidMatch || stored.body.includes(`UID:${uidMatch}`))
      .map(
        ([href, stored]) => `<d:response>
    <d:href>${href}</d:href>
    <d:propstat>
      <d:prop>
        <d:getetag>${stored.etag}</d:getetag>
        <c:calendar-data>${escapeXml(stored.body)}</c:calendar-data>
      </d:prop>
      <d:status>HTTP/1.1 200 OK</d:status>
    </d:propstat>
  </d:response>`,
      )
      .join('');
    response.writeHead(207, { 'Content-Type': 'application/xml; charset=utf-8' });
    response.end(`<?xml version="1.0" encoding="utf-8"?>
<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  ${responses}
</d:multistatus>`);
    return;
  }
  if (request.method === 'DELETE') {
    const current = objects.get(path);
    if (!current) {
      response.writeHead(404);
      response.end();
      return;
    }
    const ifMatch = request.headers['if-match'];
    if (typeof ifMatch === 'string' && ifMatch !== current.etag) {
      response.writeHead(412);
      response.end();
      return;
    }
    objects.delete(path);
    response.writeHead(204);
    response.end();
    return;
  }
  response.writeHead(405);
  response.end();
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    request.on('error', reject);
  });
}

function pathOf(uid: string): string {
  return new URL(eventHref(calendarUrl, uid)).pathname;
}

function shift(uid: string, start: string, end: string): void {
  const path = pathOf(uid);
  const current = objects.get(path);
  assert.ok(current, path);
  objects.set(path, {
    etag: `"e${etagCounter++}"`,
    lastModified: new Date().toUTCString(),
    body: current.body
      .replace(/DTSTART:[^\r\n]+/, `DTSTART:${start}`)
      .replace(/DTEND:[^\r\n]+/, `DTEND:${end}`),
  });
}

async function ensureCalendar(cookie: string): Promise<void> {
  const saved = await send('/api/admin/caldav', cookie, 'PUT', {
    calendarUrl,
    username: calendarUser,
    password: null,
  });
  if (saved.status === 200) return;
  const first = await send('/api/admin/caldav', cookie, 'PUT', {
    calendarUrl,
    username: calendarUser,
    password: calendarPassword,
  });
  assert.equal(first.status, 200, await first.text());
}

async function createAppointment(
  cookie: string,
  patientId: number,
  title: string,
): Promise<AppointmentRecord> {
  const response = await send('/api/appointments', cookie, 'POST', {
    patientId,
    title,
    startsAt: '2026-12-20T10:00',
    endsAt: '2026-12-20T10:45',
    location: 'Praxis',
    notes: '',
  });
  assert.equal(response.status, 201, await response.clone().text());
  return (await response.json()) as AppointmentRecord;
}

async function readAppointment(cookie: string, id: number): Promise<AppointmentRecord> {
  const response = await fetch(`${base}/api/appointments/${id}`, {
    headers: { cookie: pair(cookie) },
  });
  assert.equal(response.status, 200, await response.clone().text());
  return (await response.json()) as AppointmentRecord;
}

async function openTasks(cookie: string, appointmentId: number) {
  const response = await fetch(`${base}/api/appointment-tasks?status=open`, {
    headers: { cookie: pair(cookie) },
  });
  const body = (await response.json()) as AppointmentTaskListResponse;
  const counted = await fetch(`${base}/api/appointment-tasks/count`, {
    headers: { cookie: pair(cookie) },
  });
  assert.deepEqual(await counted.json(), { count: body.items.length });
  return body.items.filter((item) => item.appointmentId === appointmentId);
}

async function runJob(cookie: string): Promise<SyncRunView> {
  const response = await send('/api/admin/caldav/job/run', cookie, 'POST');
  assert.equal(response.status, 200, await response.clone().text());
  return (await response.json()) as SyncRunView;
}

function provisionDatabase(): void {
  const sql = [
    "CREATE USER IF NOT EXISTS 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    "ALTER USER 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    'DROP DATABASE IF EXISTS hp_appointment_test',
    'CREATE DATABASE hp_appointment_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci',
    "GRANT ALL PRIVILEGES ON hp_appointment_test.* TO 'hp'@'127.0.0.1'",
    'FLUSH PRIVILEGES',
  ].join('; ');
  execFileSync('sudo', ['mysql', '--socket=/var/run/mysqld/mysqld.sock', '-e', sql], {
    stdio: 'inherit',
  });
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
  return cookie;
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
