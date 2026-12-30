import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import {
  todayInBerlin,
  type PatientDetail,
  type PatientRecord,
  type SessionDetail,
  type SessionListItem,
  type SessionListResponse,
  type SessionRecord,
  type TodayOverview,
} from '@hp/shared';
import { PrismaClient } from '@prisma/client';
import type { INestApplication } from '@nestjs/common';
import { createApplication } from '../create-application';
import { loadConfig } from '../config/load-config';
import { prepareDatabase } from '../prisma/prepare-database';
import { databaseUrl } from '../prisma/database-url';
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

before(async () => {
  provisionDatabase();
  scratch = mkdtempSync(join(tmpdir(), 'hp-sessions-'));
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
  database: hp_session_test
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
  await prisma?.$disconnect().catch(() => undefined);
  await app?.close();
  restore('HP_CONFIG_PATH', originals.config);
  restore('HP_WEB_ROOT', originals.web);
  restore('TZ', originals.tz);
  if (scratch) rmSync(scratch, { recursive: true, force: true });
});

describe('Sitzungen', { concurrency: 1 }, () => {
  it('legt eine Sitzung an und zeigt sie beim Patienten und in der Übersicht', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Mara Feld', 'mara.feld@praxis.test');
    const created = await send(`/api/patients/${patient.id}/sessions`, cookie, 'POST', {
      date: '2026-06-01',
      durationMinutes: 50,
      content: '## Befund\n\n- **ruhig**\n- *warm*',
    });
    assert.equal(created.status, 201);
    const session = (await created.json()) as SessionRecord;
    assert.equal(session.patientId, patient.id);
    assert.equal(session.billingStatus, 'unbilled');
    assert.equal(session.durationMinutes, 50);
    assert.equal(session.startsAt, null);
    assert.equal(session.content, '## Befund\n\n- **ruhig**\n- *warm*');

    const onPatient = (await (
      await fetch(`${base}/api/patients/${patient.id}/sessions`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as SessionListItem[];
    assert.equal(
      onPatient.some((item) => item.id === session.id),
      true,
    );

    const overview = (await (
      await fetch(`${base}/api/sessions`, { headers: { cookie: pair(cookie) } })
    ).json()) as SessionListResponse;
    assert.equal(overview.pageSize, 30);
    const day = (await (
      await fetch(`${base}/api/statistics/today`, { headers: { cookie: pair(cookie) } })
    ).json()) as TodayOverview;
    assert.ok(day.unbilledSessions > 0);
    assert.equal(day.unbilledSessions, overview.total);
    assert.equal(
      overview.items.some((item) => item.id === session.id && item.patientName === 'Mara Feld'),
      true,
    );

    const detail = (await (
      await fetch(`${base}/api/patients/${patient.id}`, { headers: { cookie: pair(cookie) } })
    ).json()) as PatientDetail;
    assert.equal(detail.indicators.lastSession, '2026-06-01');
  });

  it('nimmt eine abgerechnete Sitzung aus der Übersicht und holt sie zurück', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Nils Berg', 'nils.berg@praxis.test');
    const session = await createSession(cookie, patient.id, {
      date: '2026-04-02',
      durationMinutes: 30,
    });

    const billed = await send(`/api/sessions/${session.id}/billing`, cookie, 'PATCH', {
      billingStatus: 'billed',
    });
    assert.equal(billed.status, 200);
    assert.equal(((await billed.json()) as SessionRecord).billingStatus, 'billed');

    const hidden = (await (
      await fetch(`${base}/api/sessions?patientId=${patient.id}`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as SessionListResponse;
    assert.equal(
      hidden.items.some((item) => item.id === session.id),
      false,
    );

    const back = await send(`/api/sessions/${session.id}/billing`, cookie, 'PATCH', {
      billingStatus: 'unbilled',
    });
    assert.equal(((await back.json()) as SessionRecord).billingStatus, 'unbilled');
    const shown = (await (
      await fetch(`${base}/api/sessions?patientId=${patient.id}`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as SessionListResponse;
    assert.equal(
      shown.items.some((item) => item.id === session.id),
      true,
    );
  });

  it('löscht eine Sitzung und schreibt das AuditEvent', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Olga Stern', 'olga.stern@praxis.test');
    const session = await createSession(cookie, patient.id, {
      date: '2026-03-11',
      durationMinutes: 40,
      content: 'Einmaliger Verlauf',
    });

    const removed = await send(`/api/sessions/${session.id}`, cookie, 'DELETE');
    assert.equal(removed.status, 204);
    const gone = await fetch(`${base}/api/sessions/${session.id}`, {
      headers: { cookie: pair(cookie) },
    });
    assert.equal(gone.status, 404);
    const onPatient = (await (
      await fetch(`${base}/api/patients/${patient.id}/sessions`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as SessionListItem[];
    assert.equal(
      onPatient.some((item) => item.id === session.id),
      false,
    );
    const overview = (await (
      await fetch(`${base}/api/sessions?patientId=${patient.id}`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as SessionListResponse;
    assert.equal(overview.total, 0);

    const audit = await prisma.auditEvent.findFirst({
      where: { entityType: 'session_note', entityId: String(session.id) },
      orderBy: { id: 'desc' },
    });
    assert.ok(audit);
    assert.equal(audit.actor, 'Verwaltung');
    assert.equal(Number.isNaN(audit.at.getTime()), false);
    const before = audit.before as { content?: string; patientId?: number };
    assert.equal(before.content, 'Einmaliger Verlauf');
    assert.equal(before.patientId, patient.id);
    assert.equal(audit.after, null);
    const still = await prisma.sessionNote.findUnique({ where: { id: session.id } });
    assert.equal(still, null);

    const patientDetail = (await (
      await fetch(`${base}/api/patients/${patient.id}`, { headers: { cookie: pair(cookie) } })
    ).json()) as PatientDetail;
    assert.equal(patientDetail.indicators.lastSession, null);
  });

  it('speichert die Uhrzeit als Dauer und sortiert neueste zuerst', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Pia Holm', 'pia.holm@praxis.test');
    const morning = await createSession(cookie, patient.id, {
      date: '2026-05-02',
      durationMinutes: null,
      startsAt: '09:00',
      endsAt: '09:45',
      content: 'Vormittag',
    });
    assert.equal(morning.durationMinutes, 45);
    assert.equal(morning.startsAt, '09:00');
    const later = await createSession(cookie, patient.id, {
      date: '2026-05-02',
      durationMinutes: null,
      startsAt: '15:00',
      endsAt: '16:00',
      content: 'Nachmittag',
    });
    const older = await createSession(cookie, patient.id, {
      date: '2026-04-01',
      durationMinutes: 20,
      content: 'Älter',
    });
    const sameDayOpen = await createSession(cookie, patient.id, {
      date: '2026-05-02',
      durationMinutes: 25,
      content: 'Ohne Uhrzeit',
    });

    const listed = (await (
      await fetch(`${base}/api/patients/${patient.id}/sessions`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as SessionListItem[];
    assert.deepEqual(
      listed.map((item) => item.id),
      [later.id, morning.id, sameDayOpen.id, older.id],
    );

    const detail = (await (
      await fetch(`${base}/api/patients/${patient.id}`, { headers: { cookie: pair(cookie) } })
    ).json()) as PatientDetail;
    assert.equal(detail.indicators.lastSession, '2026-05-02');

    const changed = await send(`/api/sessions/${morning.id}`, cookie, 'PATCH', {
      date: '2026-05-02',
      durationMinutes: null,
      startsAt: '09:00',
      endsAt: '10:00',
      content: 'Vormittag, länger',
    });
    assert.equal(changed.status, 200);
    const body = (await changed.json()) as SessionRecord;
    assert.equal(body.durationMinutes, 60);
    const viewed = (await (
      await fetch(`${base}/api/sessions/${morning.id}`, { headers: { cookie: pair(cookie) } })
    ).json()) as SessionDetail;
    const edit = viewed.audit.find((event) => event.after?.content === 'Vormittag, länger');
    assert.ok(edit);
    assert.equal(edit.actor, 'Verwaltung');
    assert.equal(edit.before?.content, 'Vormittag');
  });

  it('lehnt fehlende und ungültige Zeiten ab', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Quirin Aal', 'quirin.aal@praxis.test');
    const missingDate = await send(`/api/patients/${patient.id}/sessions`, cookie, 'POST', {
      durationMinutes: 30,
      content: 'Ohne Datum',
    });
    assert.equal(missingDate.status, 400);
    assert.match(await messageOf(missingDate), /Datum/);

    const future = await send(`/api/patients/${patient.id}/sessions`, cookie, 'POST', {
      date: tomorrow(todayInBerlin()),
      durationMinutes: 30,
      content: 'Morgen',
    });
    assert.equal(future.status, 422);
    assert.match(await messageOf(future), /Zukunft/);

    const neither = await send(`/api/patients/${patient.id}/sessions`, cookie, 'POST', {
      date: '2026-01-08',
      content: 'Ohne Zeit',
    });
    assert.equal(neither.status, 422);
    assert.match(await messageOf(neither), /Dauer oder die Uhrzeit/);

    const both = await send(`/api/patients/${patient.id}/sessions`, cookie, 'POST', {
      date: '2026-01-08',
      durationMinutes: 30,
      startsAt: '09:00',
      endsAt: '09:30',
      content: 'Beides',
    });
    assert.equal(both.status, 422);
    assert.match(await messageOf(both), /schließen sich aus/);

    const backwards = await send(`/api/patients/${patient.id}/sessions`, cookie, 'POST', {
      date: '2026-01-08',
      durationMinutes: null,
      startsAt: '12:00',
      endsAt: '11:00',
      content: 'Rückwärts',
    });
    assert.equal(backwards.status, 422);
    assert.match(await messageOf(backwards), /Endzeit/);

    const zero = await send(`/api/patients/${patient.id}/sessions`, cookie, 'POST', {
      date: '2026-01-08',
      durationMinutes: 0,
      content: 'Null',
    });
    assert.equal(zero.status, 422);
    assert.match(await messageOf(zero), /Dauer/);

    const count = await prisma.sessionNote.count({ where: { patientId: patient.id } });
    assert.equal(count, 0);
  });

  it('filtert die Übersicht nach Zeitraum und Patient', async () => {
    const cookie = await adminCookie();
    const ada = await createPatient(cookie, 'Ada Filter', 'ada.filter@praxis.test');
    const ben = await createPatient(cookie, 'Ben Filter', 'ben.filter@praxis.test');
    const january = await createSession(cookie, ada.id, {
      date: '2026-01-10',
      durationMinutes: 20,
      content: 'Januar',
    });
    const februaryAda = await createSession(cookie, ada.id, {
      date: '2026-02-10',
      durationMinutes: 20,
      content: 'Februar Ada',
    });
    const februaryBen = await createSession(cookie, ben.id, {
      date: '2026-02-10',
      durationMinutes: 20,
      content: 'Februar Ben',
    });

    const ranged = (await (
      await fetch(`${base}/api/sessions?from=2026-02-01&to=2026-02-28&patientId=${ada.id}`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as SessionListResponse;
    assert.deepEqual(
      ranged.items.map((item) => item.id),
      [februaryAda.id],
    );

    const february = (await (
      await fetch(`${base}/api/sessions?from=2026-02-01&to=2026-02-10`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as SessionListResponse;
    const februaryIds = february.items.map((item) => item.id);
    assert.equal(februaryIds.includes(februaryAda.id), true);
    assert.equal(februaryIds.includes(februaryBen.id), true);
    assert.equal(februaryIds.includes(january.id), false);

    const swapped = await fetch(`${base}/api/sessions?from=2026-03-02&to=2026-03-01`, {
      headers: { cookie: pair(cookie) },
    });
    assert.equal(swapped.status, 400);
    assert.match(await messageOf(swapped), /Zeitraum/);

    const inactive = await send(`/api/patients/${ben.id}/active`, cookie, 'PATCH', {
      active: false,
    });
    assert.equal(inactive.status, 200);
    const still = (await (
      await fetch(`${base}/api/sessions?patientId=${ben.id}`, { headers: { cookie: pair(cookie) } })
    ).json()) as SessionListResponse;
    assert.equal(
      still.items.some((item) => item.id === februaryBen.id),
      true,
    );
  });

  it('blättert bei mehr als 30 Sitzungen', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Seite Viel', 'seite.viel@praxis.test');
    for (let index = 1; index <= 31; index += 1) {
      const response = await send(`/api/patients/${patient.id}/sessions`, cookie, 'POST', {
        date: '2025-11-01',
        durationMinutes: 15,
        content: `Eintrag ${String(index).padStart(2, '0')}`,
      });
      assert.equal(response.status, 201);
    }
    const first = (await (
      await fetch(`${base}/api/sessions?patientId=${patient.id}&page=1`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as SessionListResponse;
    const second = (await (
      await fetch(`${base}/api/sessions?patientId=${patient.id}&page=2`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as SessionListResponse;
    assert.equal(first.total, 31);
    assert.equal(first.items.length, 30);
    assert.equal(second.items.length, 1);
    assert.equal(first.items[0]?.excerpt, 'Eintrag 31');
    assert.equal(second.items[0]?.excerpt, 'Eintrag 01');
  });

  it('sortiert die Übersicht über den gesamten Bestand', async () => {
    const cookie = await adminCookie();
    const alma = await createPatient(cookie, 'Alma Sort', 'alma.sort@praxis.test');
    const zeno = await createPatient(cookie, 'Zeno Sort', 'zeno.sort@praxis.test');
    const old = await createSession(cookie, zeno.id, { date: '2020-03-01', durationMinutes: 20 });
    const mid = await createSession(cookie, zeno.id, { date: '2020-03-02', durationMinutes: 20 });
    for (let index = 0; index < 30; index += 1) {
      await createSession(cookie, alma.id, { date: '2020-03-10', durationMinutes: 20 });
    }
    const get = (query: string) =>
      fetch(`${base}/api/sessions?from=2020-03-01&to=2020-03-31&${query}`, {
        headers: { cookie: pair(cookie) },
      });
    const list = async (query: string) => (await (await get(query)).json()) as SessionListResponse;
    const ids = async (query: string) => (await list(query)).items.map((item) => item.id);
    assert.deepEqual((await ids('sort=date&dir=asc')).slice(0, 2), [old.id, mid.id]);
    assert.deepEqual((await ids('sort=patient&dir=desc')).slice(0, 2), [mid.id, old.id]);
    assert.deepEqual(await ids('sort=patient&dir=asc&page=2'), [mid.id, old.id]);
    const none = await list(`billing=billed&patientId=${zeno.id}`);
    assert.equal(none.total, 0);
    assert.equal(none.patientName, 'Zeno Sort');
    assert.equal((await list('')).items[0]?.invoice, null);
    assert.equal((await get('sort=content')).status, 400);
  });

  it('liefert die Editor-Formate nur nach Anmeldung', async () => {
    assert.equal((await fetch(`${base}/api/editor-config`)).status, 401);
    const response = await send('/api/editor-config', await adminCookie(), 'GET');
    assert.equal(response.status, 200);
    const all = ['ueberschriften', 'listen', 'fett', 'kursiv', 'links'];
    assert.deepEqual(await response.json(), {
      sitzungen: all,
      therapieplaene: all,
      rechnungen: ['listen', 'fett', 'kursiv'],
      vorlagen: all,
    });
  });

  it('verlangt eine Anmeldung', async () => {
    const response = await fetch(`${base}/api/sessions`);
    assert.equal(response.status, 401);
  });
});

function tomorrow(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) throw new Error('Kein Datum');
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + 1));
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

async function messageOf(response: Response): Promise<string> {
  const payload = (await response.json()) as { message: string | string[] };
  return Array.isArray(payload.message) ? payload.message.join(' ') : payload.message;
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

async function createSession(
  cookie: string,
  patientId: number,
  body: Record<string, unknown>,
): Promise<SessionRecord> {
  const response = await send(`/api/patients/${patientId}/sessions`, cookie, 'POST', {
    content: 'Notiz',
    ...body,
  });
  assert.equal(response.status, 201, await response.clone().text());
  return (await response.json()) as SessionRecord;
}

function provisionDatabase(): void {
  const sql = [
    "CREATE USER IF NOT EXISTS 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    "ALTER USER 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    'DROP DATABASE IF EXISTS hp_session_test',
    'CREATE DATABASE hp_session_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci',
    "GRANT ALL PRIVILEGES ON hp_session_test.* TO 'hp'@'127.0.0.1'",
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
