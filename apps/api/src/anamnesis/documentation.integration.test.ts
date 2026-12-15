import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import type {
  AnamnesisDetail,
  AnamnesisListItem,
  AnamnesisRecord,
  AnamnesisTemplateListItem,
  AnamnesisTemplateOption,
  AnamnesisTemplateRecord,
  PatientRecord,
  RoleItem,
  TherapyPlanDetail,
  TherapyPlanListItem,
  TherapyPlanRecord,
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

const templateFields = [
  { key: 'f1', label: 'Beschwerden', type: 'text', required: true, options: [] },
  { key: 'f2', label: 'Schlaf', type: 'select', required: true, options: ['gut', 'schlecht'] },
  { key: 'f3', label: 'Seit', type: 'date', required: false, options: [] },
  {
    key: 'f4',
    label: 'Bereiche',
    type: 'multiselect',
    required: false,
    options: ['Kopf', 'Rücken'],
  },
];

before(async () => {
  provisionDatabase();
  scratch = mkdtempSync(join(tmpdir(), 'hp-documentation-'));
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
  database: hp_documentation_test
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

describe('Anamnese und Therapiepläne', { concurrency: 1 }, () => {
  it('legt eine Vorlage mit allen Feldtypen an und zeigt sie in der Auswahl', async () => {
    const cookie = await adminCookie();
    const created = await send('/api/admin/anamnesis-templates', cookie, 'POST', {
      name: 'Erstgespräch',
      fields: templateFields,
    });
    assert.equal(created.status, 201);
    const template = (await created.json()) as AnamnesisTemplateRecord;
    assert.equal(template.active, true);
    assert.deepEqual(
      template.fields.map((field) => field.type),
      ['text', 'select', 'date', 'multiselect'],
    );

    const options = (await (
      await fetch(`${base}/api/anamnesis-templates/options`, { headers: { cookie: pair(cookie) } })
    ).json()) as AnamnesisTemplateOption[];
    const found = options.find((item) => item.id === template.id);
    assert.ok(found);
    assert.equal(found.name, 'Erstgespräch');
    assert.equal(found.fields.length, 4);
  });

  it('speichert eine Anamnese beim Patienten und schreibt beim Ändern ein AuditEvent', async () => {
    const cookie = await adminCookie();
    const template = await createTemplate(cookie, 'Folgeanamnese');
    const patient = await createPatient(cookie, 'Nora Berg', 'nora.berg@praxis.test');
    const created = await send(`/api/patients/${patient.id}/anamneses`, cookie, 'POST', {
      templateId: template.id,
      date: '2026-06-01',
      answers: {
        f1: 'Kopfschmerz seit dem Morgen',
        f2: 'schlecht',
        f3: '2020-05-01',
        f4: ['Rücken', 'Kopf'],
      },
    });
    assert.equal(created.status, 201);
    const anamnesis = (await created.json()) as AnamnesisRecord;
    assert.equal(anamnesis.patientId, patient.id);
    assert.equal(anamnesis.templateName, 'Folgeanamnese');
    assert.deepEqual(anamnesis.answers.f4, ['Kopf', 'Rücken']);

    const onPatient = (await (
      await fetch(`${base}/api/patients/${patient.id}/anamneses`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as AnamnesisListItem[];
    assert.equal(
      onPatient.some((item) => item.id === anamnesis.id && item.excerpt.includes('Kopfschmerz')),
      true,
    );

    const updated = await send(`/api/anamneses/${anamnesis.id}`, cookie, 'PATCH', {
      date: '2026-06-02',
      answers: {
        f1: 'Nachkontrolle',
        f2: 'gut',
        f3: '2020-05-01',
        f4: ['Kopf'],
      },
    });
    assert.equal(updated.status, 200);
    const detail = (await (
      await fetch(`${base}/api/anamneses/${anamnesis.id}`, { headers: { cookie: pair(cookie) } })
    ).json()) as AnamnesisDetail;
    const change = detail.audit.find((event) => event.before !== null);
    assert.ok(change);
    assert.equal(change.actor, 'Verwaltung');
    assert.equal(change.before?.f1, 'Kopfschmerz seit dem Morgen');
    assert.equal(change.after?.f1, 'Nachkontrolle');
    assert.equal(change.before?.date, '2026-06-01');
    assert.equal(change.after?.date, '2026-06-02');

    const row = await prisma.auditEvent.findFirst({
      where: { entityType: 'anamnesis', entityId: String(anamnesis.id), actor: 'Verwaltung' },
      orderBy: { id: 'desc' },
    });
    assert.ok(row);
    assert.equal((row.after as { f1?: string }).f1, 'Nachkontrolle');
  });

  it('zeigt mehrere Anamnesen neueste zuerst', async () => {
    const cookie = await adminCookie();
    const template = await createTemplate(cookie, 'Verlauf');
    const patient = await createPatient(cookie, 'Levin Ott', 'levin.ott@praxis.test');
    const first = await fill(cookie, patient.id, template.id, '2026-01-02', 'erster');
    const second = await fill(cookie, patient.id, template.id, '2026-03-01', 'zweiter');
    const third = await fill(cookie, patient.id, template.id, '2026-01-02', 'dritter');
    const list = (await (
      await fetch(`${base}/api/patients/${patient.id}/anamneses`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as AnamnesisListItem[];
    assert.deepEqual(
      list.map((item) => item.id),
      [second.id, third.id, first.id],
    );
  });

  it('nimmt eine deaktivierte Vorlage aus der Auswahl und lässt Bestehendes änderbar', async () => {
    const cookie = await adminCookie();
    const template = await createTemplate(cookie, 'Archivbogen');
    const patient = await createPatient(cookie, 'Mira Sen', 'mira.sen@praxis.test');
    const existing = await fill(cookie, patient.id, template.id, '2026-04-01', 'bleibt');
    const deactivated = await send(
      `/api/admin/anamnesis-templates/${template.id}/active`,
      cookie,
      'PATCH',
      { active: false },
    );
    assert.equal(deactivated.status, 200);
    assert.equal(((await deactivated.json()) as AnamnesisTemplateRecord).active, false);

    const options = (await (
      await fetch(`${base}/api/anamnesis-templates/options`, { headers: { cookie: pair(cookie) } })
    ).json()) as AnamnesisTemplateOption[];
    assert.equal(
      options.some((item) => item.id === template.id),
      false,
    );
    const listed = (await (
      await fetch(`${base}/api/admin/anamnesis-templates`, { headers: { cookie: pair(cookie) } })
    ).json()) as AnamnesisTemplateListItem[];
    assert.equal(listed.find((item) => item.id === template.id)?.active, false);

    const rejected = await send(`/api/patients/${patient.id}/anamneses`, cookie, 'POST', {
      templateId: template.id,
      date: '2026-04-02',
      answers: answers('neu'),
    });
    assert.equal(rejected.status, 422);
    assert.match(await messageOf(rejected), /nicht mehr wählbar/);

    const edited = await send(`/api/anamneses/${existing.id}`, cookie, 'PATCH', {
      date: '2026-04-03',
      answers: answers('korrigiert'),
    });
    assert.equal(edited.status, 200);
    assert.equal(((await edited.json()) as AnamnesisRecord).answers.f1, 'korrigiert');
  });

  it('behält den Vorlagenstand, wenn die Vorlage danach geändert wird', async () => {
    const cookie = await adminCookie();
    const template = await createTemplate(cookie, 'Stand');
    const patient = await createPatient(cookie, 'Tilo Reh', 'tilo.reh@praxis.test');
    const filled = await fill(cookie, patient.id, template.id, '2026-05-01', 'ursprünglich');
    const renamed = await send(`/api/admin/anamnesis-templates/${template.id}`, cookie, 'PATCH', {
      name: 'Stand neu',
      fields: [{ key: 'f1', label: 'Neues Feld', type: 'text', required: false, options: [] }],
    });
    assert.equal(renamed.status, 200);
    const detail = (await (
      await fetch(`${base}/api/anamneses/${filled.id}`, { headers: { cookie: pair(cookie) } })
    ).json()) as AnamnesisDetail;
    assert.equal(detail.templateName, 'Stand');
    assert.equal(detail.fields[0]?.label, 'Beschwerden');
    assert.equal(detail.answers.f1, 'ursprünglich');
  });

  it('verweigert der Assistenz die Vorlagen und erlaubt das Ausfüllen', async () => {
    const admin = await adminCookie();
    const template = await createTemplate(admin, 'Für Assistenz');
    const patient = await createPatient(admin, 'Ada Quell', 'ada.quell@praxis.test');
    const roles = (await (
      await fetch(`${base}/api/roles`, { headers: { cookie: pair(admin) } })
    ).json()) as RoleItem[];
    const assistant = roles.find((role) => role.key === 'assistent');
    assert.ok(assistant);
    const created = await send('/api/users', admin, 'POST', {
      username: 'assistenz',
      displayName: 'Assistenz',
      email: 'assistenz@praxis.test',
      password: 'assistenz-passwort',
      passwordRepeat: 'assistenz-passwort',
      roleId: assistant.id,
    });
    assert.equal(created.status, 201);
    const cookie = await login('assistenz', 'assistenz-passwort');
    const forbidden = await send('/api/admin/anamnesis-templates', cookie, 'POST', {
      name: 'Nicht erlaubt',
      fields: templateFields,
    });
    assert.equal(forbidden.status, 403);
    const allowed = await fill(cookie, patient.id, template.id, '2026-02-02', 'von der Assistenz');
    assert.equal(allowed.answers.f1, 'von der Assistenz');
  });

  it('legt einen Therapieplan an, zeigt ihn beim Patienten und protokolliert die Änderung', async () => {
    const cookie = await adminCookie();
    const patient = await createPatient(cookie, 'Jona Feld', 'jona.feld@praxis.test');
    const created = await send(`/api/patients/${patient.id}/therapy-plans`, cookie, 'POST', {
      title: 'Ruhe und Wärme',
      date: '2026-07-01',
      content: '## Ziel\n\n- **wärmen**',
    });
    assert.equal(created.status, 201);
    const plan = (await created.json()) as TherapyPlanRecord;
    assert.equal(plan.patientId, patient.id);
    assert.equal(plan.title, 'Ruhe und Wärme');

    const older = await send(`/api/patients/${patient.id}/therapy-plans`, cookie, 'POST', {
      title: 'Älterer Plan',
      date: '2026-01-15',
      content: 'Beobachten',
    });
    assert.equal(older.status, 201);

    const list = (await (
      await fetch(`${base}/api/patients/${patient.id}/therapy-plans`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as TherapyPlanListItem[];
    assert.deepEqual(
      list.map((item) => item.title),
      ['Ruhe und Wärme', 'Älterer Plan'],
    );

    const updated = await send(`/api/therapy-plans/${plan.id}`, cookie, 'PATCH', {
      title: 'Ruhe, Wärme, Bewegung',
      date: '2026-07-01',
      content: '## Ziel\n\n- **wärmen**',
    });
    assert.equal(updated.status, 200);
    const detail = (await (
      await fetch(`${base}/api/therapy-plans/${plan.id}`, { headers: { cookie: pair(cookie) } })
    ).json()) as TherapyPlanDetail;
    const change = detail.audit.find((event) => event.before !== null);
    assert.ok(change);
    assert.equal(change.before?.title, 'Ruhe und Wärme');
    assert.equal(change.after?.title, 'Ruhe, Wärme, Bewegung');
    const row = await prisma.auditEvent.findFirst({
      where: { entityType: 'therapy_plan', entityId: String(plan.id) },
      orderBy: { id: 'desc' },
    });
    assert.equal((row?.after as { title?: string } | undefined)?.title, 'Ruhe, Wärme, Bewegung');
  });
});

function answers(text: string): Record<string, unknown> {
  return { f1: text, f2: 'gut', f3: '', f4: [] };
}

async function createTemplate(cookie: string, name: string): Promise<AnamnesisTemplateRecord> {
  const response = await send('/api/admin/anamnesis-templates', cookie, 'POST', {
    name,
    fields: templateFields,
  });
  assert.equal(response.status, 201, await response.clone().text());
  return (await response.json()) as AnamnesisTemplateRecord;
}

async function fill(
  cookie: string,
  patientId: number,
  templateId: number,
  date: string,
  text: string,
): Promise<AnamnesisRecord> {
  const response = await send(`/api/patients/${patientId}/anamneses`, cookie, 'POST', {
    templateId,
    date,
    answers: answers(text),
  });
  assert.equal(response.status, 201, await response.clone().text());
  return (await response.json()) as AnamnesisRecord;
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

function provisionDatabase(): void {
  const sql = [
    "CREATE USER IF NOT EXISTS 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    "ALTER USER 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    'DROP DATABASE IF EXISTS hp_documentation_test',
    'CREATE DATABASE hp_documentation_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci',
    "GRANT ALL PRIVILEGES ON hp_documentation_test.* TO 'hp'@'127.0.0.1'",
    'FLUSH PRIVILEGES',
  ].join('; ');
  execFileSync('sudo', ['mysql', '--socket=/var/run/mysqld/mysqld.sock', '-e', sql], {
    stdio: 'inherit',
  });
}

async function adminCookie(): Promise<string> {
  return login('admin', password);
}

async function login(username: string, secret: string): Promise<string> {
  const response = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password: secret }),
  });
  assert.equal(response.status, 200);
  const cookie = setCookies(response).find((line) => line.startsWith(`${SESSION_COOKIE}=`));
  assert.ok(cookie);
  return cookie;
}

async function messageOf(response: Response): Promise<string> {
  const payload = (await response.json()) as { message: string | string[] };
  return Array.isArray(payload.message) ? payload.message.join(' ') : payload.message;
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
