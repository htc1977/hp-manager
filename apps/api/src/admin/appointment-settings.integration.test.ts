import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import {
  addCalendarDays,
  todayInBerlin,
  type AppointmentRecord,
  type AppointmentReminderRunView,
  type AppointmentSettings,
  type PatientRecord,
} from '@hp/shared';
import type { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { SESSION_COOKIE } from '../auth/session.middleware';
import { loadConfig } from '../config/load-config';
import { createApplication } from '../create-application';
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
  scratch = mkdtempSync(join(tmpdir(), 'hp-appointment-settings-'));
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
  database: hp_appointment_settings_test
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
  mkdirSync(MAIL_DEBUG_DIR, { recursive: true });
});

after(async () => {
  await prisma?.$disconnect().catch(() => undefined);
  await app?.close();
  if (scratch) rmSync(scratch, { recursive: true, force: true });
  restore('HP_CONFIG_PATH', originals.config);
  restore('HP_WEB_ROOT', originals.web);
  restore('TZ', originals.tz);
});

describe('Termineinstellungen und Erinnerungen', { concurrency: 1 }, () => {
  it('liefert die Voreinstellung und speichert gültige Werte', async () => {
    const cookie = await adminCookie();
    const initial = await readSettings(cookie);
    assert.equal(initial.defaultDurationMinutes, 60);
    assert.equal(initial.reminderDays, 1);

    const saved = await send('/api/admin/appointment-settings', cookie, 'PUT', {
      defaultDurationMinutes: 45,
      reminderDays: 2,
    });
    assert.equal(saved.status, 200, await saved.clone().text());
    const body = (await saved.json()) as AppointmentSettings;
    assert.equal(body.defaultDurationMinutes, 45);
    assert.equal(body.reminderDays, 2);

    const again = await readSettings(cookie);
    assert.equal(again.defaultDurationMinutes, 45);
    assert.equal(again.reminderDays, 2);

    const staff = await fetch(`${base}/api/appointment-settings`, {
      headers: { cookie: pair(cookie) },
    });
    assert.equal(staff.status, 200);
    assert.deepEqual(await staff.json(), again);
  });

  it('lehnt eine Standardlänge von 0 oder negativ ab', async () => {
    const cookie = await adminCookie();
    const zero = await send('/api/admin/appointment-settings', cookie, 'PUT', {
      defaultDurationMinutes: 0,
      reminderDays: 2,
    });
    assert.equal(zero.status >= 400, true);
    const negative = await send('/api/admin/appointment-settings', cookie, 'PUT', {
      defaultDurationMinutes: -15,
      reminderDays: 2,
    });
    assert.equal(negative.status >= 400, true);
    const stored = await readSettings(cookie);
    assert.equal(stored.defaultDurationMinutes, 45);
  });

  it('ändert bestehende Termine nicht, wenn die Standardlänge wechselt', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Dauer Patient', 'dauer@example.test');
    const created = await createAppointment(cookie, patient.id, 'Bestehend', 3, 60);
    const beforeStart = created.startsAt;
    const beforeEnd = created.endsAt;
    const saved = await send('/api/admin/appointment-settings', cookie, 'PUT', {
      defaultDurationMinutes: 30,
      reminderDays: 2,
    });
    assert.equal(saved.status, 200, await saved.clone().text());
    const loaded = await readAppointment(cookie, created.id);
    assert.equal(loaded.startsAt, beforeStart);
    assert.equal(loaded.endsAt, beforeEnd);
  });

  it('meldet fehlendes SMTP beim manuellen Erinnerungslauf', async () => {
    const cookie = await adminCookie();
    const debugOff = await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: false });
    assert.equal(debugOff.status, 200, await debugOff.clone().text());
    const run = await send('/api/admin/appointment-reminders/run', cookie, 'POST');
    assert.equal(run.status, 422, await run.clone().text());
    assert.match(((await run.json()) as { message: string }).message, /SMTP-Zugang/);
  });

  it('versendet Erinnerungen zum eingestellten Kalendertag und nicht erneut', async () => {
    const cookie = await adminCookie();
    const debug = await send('/api/admin/mail-debug', cookie, 'PUT', { enabled: true });
    assert.equal(debug.status, 200, await debug.clone().text());
    const settings = await send('/api/admin/appointment-settings', cookie, 'PUT', {
      defaultDurationMinutes: 45,
      reminderDays: 2,
    });
    assert.equal(settings.status, 200, await settings.clone().text());

    const patient = await createPatient(cookie, 'Erinnerung Patient', 'erinnerung@example.test');
    const due = await createAppointment(cookie, patient.id, 'In zwei Tagen', 2, 45);
    const later = await createAppointment(cookie, patient.id, 'In drei Tagen', 3, 45);
    const before = new Set(readdirSync(MAIL_DEBUG_DIR));

    const pending = await fetch(`${base}/api/admin/appointment-reminders/pending`, {
      headers: { cookie: pair(cookie) },
    });
    assert.equal(pending.status, 200, await pending.clone().text());
    assert.equal(((await pending.json()) as { count: number }).count, 1);
    const first = await runReminders(cookie);
    assert.equal(first.failed, 0);
    const dueRow = await prisma.appointment.findUniqueOrThrow({ where: { id: due.id } });
    const laterRow = await prisma.appointment.findUniqueOrThrow({ where: { id: later.id } });
    assert.ok(dueRow.reminderSentAt);
    assert.equal(laterRow.reminderSentAt, null);

    const created = readdirSync(MAIL_DEBUG_DIR).filter((name) => !before.has(name));
    assert.equal(
      created.some((name) => {
        const raw = readFileSync(join(MAIL_DEBUG_DIR, name), 'utf8');
        return raw.includes('erinnerung@example.test') && raw.includes('In zwei Tagen');
      }),
      true,
    );
    assert.equal(
      created.some((name) =>
        readFileSync(join(MAIL_DEBUG_DIR, name), 'utf8').includes('In drei Tagen'),
      ),
      false,
    );

    const second = await runReminders(cookie);
    assert.equal(second.sent, 0);
    const afterSecond = readdirSync(MAIL_DEBUG_DIR).filter((name) => !before.has(name));
    assert.equal(afterSecond.length, created.length);

    const widened = await send('/api/admin/appointment-settings', cookie, 'PUT', {
      defaultDurationMinutes: 45,
      reminderDays: 3,
    });
    assert.equal(widened.status, 200, await widened.clone().text());
    const third = await runReminders(cookie);
    assert.equal(third.failed, 0);
    const laterAfter = await prisma.appointment.findUniqueOrThrow({ where: { id: later.id } });
    assert.ok(laterAfter.reminderSentAt);
  });
});

async function readSettings(cookie: string): Promise<AppointmentSettings> {
  const response = await fetch(`${base}/api/admin/appointment-settings`, {
    headers: { cookie: pair(cookie) },
  });
  assert.equal(response.status, 200, await response.clone().text());
  return (await response.json()) as AppointmentSettings;
}

async function runReminders(cookie: string): Promise<AppointmentReminderRunView> {
  const response = await send('/api/admin/appointment-reminders/run', cookie, 'POST');
  assert.equal(response.status, 200, await response.clone().text());
  return (await response.json()) as AppointmentReminderRunView;
}

async function createAppointment(
  cookie: string,
  patientId: number,
  title: string,
  daysFromToday: number,
  durationMinutes: number,
): Promise<AppointmentRecord> {
  const day = addCalendarDays(todayInBerlin(), daysFromToday);
  assert.ok(day);
  const startsAt = `${day}T10:00`;
  const endsAt = `${day}T${String(10 + Math.floor(durationMinutes / 60)).padStart(2, '0')}:${String(durationMinutes % 60).padStart(2, '0')}`;
  const response = await send('/api/appointments', cookie, 'POST', {
    patientId,
    title,
    startsAt,
    endsAt,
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

function provisionDatabase(): void {
  const sql = [
    "CREATE USER IF NOT EXISTS 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    "ALTER USER 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    'DROP DATABASE IF EXISTS hp_appointment_settings_test',
    'CREATE DATABASE hp_appointment_settings_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci',
    "GRANT ALL PRIVILEGES ON hp_appointment_settings_test.* TO 'hp'@'127.0.0.1'",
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
