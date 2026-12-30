import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { PrismaClient } from '@prisma/client';
import type { INestApplication } from '@nestjs/common';
import type { PatientDetail, PatientListResponse, PatientOption, PatientRecord } from '@hp/shared';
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
  scratch = mkdtempSync(join(tmpdir(), 'hp-patients-'));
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
  database: hp_patient_test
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

describe('Patienten', { concurrency: 1 }, () => {
  it('legt einen Patienten an und zeigt ihn in der Liste', async () => {
    const cookie = await adminCookie();
    const created = await send('/api/patients', cookie, 'POST', patientBody());
    assert.equal(created.status, 201);
    const row = (await created.json()) as PatientRecord;
    assert.equal(row.name, 'Anna Berger');
    assert.equal(row.active, true);
    assert.equal(row.birthDate, '1984-03-12');

    const listed = await fetch(`${base}/api/patients`, { headers: { cookie: pair(cookie) } });
    assert.equal(listed.status, 200);
    const page = (await listed.json()) as PatientListResponse;
    assert.equal(page.pageSize, 30);
    assert.ok(page.items.some((item) => item.id === row.id && item.email === row.email));
  });

  it('lehnt einen Patienten ohne E-Mail ab', async () => {
    const cookie = await adminCookie();
    const body = patientBody({ email: 'fehlt-email@praxis.test' });
    delete body.email;
    const denied = await send('/api/patients', cookie, 'POST', body);
    assert.equal(denied.status, 400);
    const payload = (await denied.json()) as { message: string | string[] };
    const message = Array.isArray(payload.message) ? payload.message.join(' ') : payload.message;
    assert.match(message, /E-Mail/);
    const count = await prisma.patient.count({ where: { name: 'Anna Berger', email: '' } });
    assert.equal(count, 0);
  });

  it('nimmt deaktivierte Patienten aus Liste und Auswahl und holt sie zurück', async () => {
    const cookie = await adminCookie();
    const created = (await (
      await send(
        '/api/patients',
        cookie,
        'POST',
        patientBody({
          name: 'Clara Holm',
          email: 'clara.holm@praxis.test',
        }),
      )
    ).json()) as PatientRecord;

    const off = await send(`/api/patients/${created.id}/active`, cookie, 'PATCH', {
      active: false,
    });
    assert.equal(off.status, 200);
    assert.equal(((await off.json()) as PatientRecord).active, false);

    const standard = (await (
      await fetch(`${base}/api/patients`, { headers: { cookie: pair(cookie) } })
    ).json()) as PatientListResponse;
    assert.equal(
      standard.items.some((item) => item.id === created.id),
      false,
    );

    const options = (await (
      await fetch(`${base}/api/patients/options`, { headers: { cookie: pair(cookie) } })
    ).json()) as PatientOption[];
    assert.equal(
      options.some((item) => item.id === created.id),
      false,
    );

    const all = (await (
      await fetch(`${base}/api/patients?activeOnly=false`, { headers: { cookie: pair(cookie) } })
    ).json()) as PatientListResponse;
    assert.equal(
      all.items.some((item) => item.id === created.id && item.active === false),
      true,
    );

    const on = await send(`/api/patients/${created.id}/active`, cookie, 'PATCH', { active: true });
    assert.equal(((await on.json()) as PatientRecord).active, true);
    const back = (await (
      await fetch(`${base}/api/patients`, { headers: { cookie: pair(cookie) } })
    ).json()) as PatientListResponse;
    assert.equal(
      back.items.some((item) => item.id === created.id),
      true,
    );
    const optionsAgain = (await (
      await fetch(`${base}/api/patients/options`, { headers: { cookie: pair(cookie) } })
    ).json()) as PatientOption[];
    assert.equal(
      optionsAgain.some((item) => item.id === created.id),
      true,
    );
  });

  it('schreibt beim Umbenennen ein einsehbares AuditEvent', async () => {
    const cookie = await adminCookie();
    const created = (await (
      await send(
        '/api/patients',
        cookie,
        'POST',
        patientBody({ name: 'Dirk Sommer', email: 'dirk.sommer@praxis.test' }),
      )
    ).json()) as PatientRecord;
    const renamed = await send(
      `/api/patients/${created.id}`,
      cookie,
      'PATCH',
      patientBody({ name: 'Dirk Winter', email: 'dirk.sommer@praxis.test' }),
    );
    assert.equal(renamed.status, 200);

    const detail = await fetch(`${base}/api/patients/${created.id}`, {
      headers: { cookie: pair(cookie) },
    });
    assert.equal(detail.status, 200);
    const body = (await detail.json()) as PatientDetail;
    const change = body.audit.find((event) => event.after?.name === 'Dirk Winter');
    assert.ok(change);
    assert.equal(change.actor, 'Verwaltung');
    assert.equal(Number.isNaN(Date.parse(change.at)), false);
    assert.equal(change.before?.name, 'Dirk Sommer');
    assert.equal(body.indicators.openInvoices, 0);
    assert.equal(body.indicators.lastSession, null);
    assert.equal(body.indicators.nextAppointment, null);
    assert.equal(body.indicators.openInvoiceAmount, '0.00');
    assert.equal(body.indicators.previousAppointment, null);
    assert.equal(body.indicators.openAnamneses, 0);
  });

  it('findet einen Teil des Namens oder der E-Mail', async () => {
    const cookie = await adminCookie();
    await send(
      '/api/patients',
      cookie,
      'POST',
      patientBody({ name: 'Elena Quell', email: 'elena.quell@praxis.test' }),
    );
    await send(
      '/api/patients',
      cookie,
      'POST',
      patientBody({ name: 'Finn Wald', email: 'finn.wald@example.test' }),
    );

    const byName = (await (
      await fetch(`${base}/api/patients?q=${encodeURIComponent('uell')}`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as PatientListResponse;
    assert.deepEqual(
      byName.items.map((item) => item.name),
      ['Elena Quell'],
    );

    const byMail = (await (
      await fetch(`${base}/api/patients?q=${encodeURIComponent('EXAMPLE.TEST')}`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as PatientListResponse;
    assert.deepEqual(
      byMail.items.map((item) => item.email),
      ['finn.wald@example.test'],
    );

    const literal = (await (
      await fetch(`${base}/api/patients?q=${encodeURIComponent('%')}`, {
        headers: { cookie: pair(cookie) },
      })
    ).json()) as PatientListResponse;
    assert.equal(literal.total, 0);
  });

  it('blättert bei mehr als 30 Patienten', async () => {
    const cookie = await adminCookie();
    const marker = `Seite ${Date.now()}`;
    for (let index = 1; index <= 31; index += 1) {
      const number = String(index).padStart(2, '0');
      const response = await send(
        '/api/patients',
        cookie,
        'POST',
        patientBody({
          name: `${marker} ${number}`,
          email: `seite-${number}-${marker.split(' ')[1]}@praxis.test`,
        }),
      );
      assert.equal(response.status, 201);
    }
    const query = `q=${encodeURIComponent(marker)}`;
    const first = (await (
      await fetch(`${base}/api/patients?${query}&page=1`, { headers: { cookie: pair(cookie) } })
    ).json()) as PatientListResponse;
    const second = (await (
      await fetch(`${base}/api/patients?${query}&page=2`, { headers: { cookie: pair(cookie) } })
    ).json()) as PatientListResponse;
    assert.equal(first.total, 31);
    assert.equal(first.pageSize, 30);
    assert.equal(first.items.length, 30);
    assert.equal(second.items.length, 1);
    assert.equal(second.items[0]?.name, `${marker} 31`);
    const options = (await (
      await fetch(`${base}/api/patients/options`, { headers: { cookie: pair(cookie) } })
    ).json()) as PatientOption[];
    assert.equal(options.filter((item) => item.name.startsWith(marker)).length, 31);
  });

  it('sortiert über den gesamten Bestand', async () => {
    const cookie = await adminCookie();
    for (let index = 1; index <= 31; index += 1) {
      const number = String(index).padStart(2, '0');
      const response = await send(
        '/api/patients',
        cookie,
        'POST',
        patientBody({
          name: `Sortierfall ${number}`,
          email: `sortier-${number}@praxis.test`,
          city: index === 31 ? 'Aachen' : 'Ulm',
          birthDate: `1980-01-${number}`,
        }),
      );
      assert.equal(response.status, 201);
    }
    const get = (query: string) =>
      fetch(`${base}/api/patients?q=Sortierfall&${query}`, { headers: { cookie: pair(cookie) } });
    const first = async (query: string) =>
      ((await (await get(query)).json()) as PatientListResponse).items[0]?.name;
    assert.equal(await first('sort=name&dir=desc'), 'Sortierfall 31');
    assert.equal(await first('sort=name&dir=desc&page=2'), 'Sortierfall 01');
    assert.equal(await first('sort=birthDate&dir=desc'), 'Sortierfall 31');
    assert.equal(await first('sort=email&dir=desc'), 'Sortierfall 31');
    assert.equal(await first('sort=city&dir=asc'), 'Sortierfall 31');
    assert.equal(await first('sort=city&dir=desc'), 'Sortierfall 01');
    assert.equal((await get('sort=notes')).status, 400);
    assert.equal((await get('sort=name&dir=up')).status, 400);
  });

  it('lässt hartes Löschen nicht zu', async () => {
    const cookie = await adminCookie();
    const created = (await (
      await send(
        '/api/patients',
        cookie,
        'POST',
        patientBody({ name: 'Greta Lind', email: 'greta.lind@praxis.test' }),
      )
    ).json()) as PatientRecord;
    const removed = await send(`/api/patients/${created.id}`, cookie, 'DELETE');
    assert.equal(removed.status, 404);
    const still = await prisma.patient.findUnique({ where: { id: created.id } });
    assert.equal(still?.name, 'Greta Lind');
    assert.equal(still?.active, true);
  });

  it('verlangt eine Anmeldung', async () => {
    const response = await fetch(`${base}/api/patients`);
    assert.equal(response.status, 401);
  });
});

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
    notes: 'Erstkontakt',
    ...overrides,
  };
}

function provisionDatabase(): void {
  const sql = [
    "CREATE USER IF NOT EXISTS 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    "ALTER USER 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    'DROP DATABASE IF EXISTS hp_patient_test',
    'CREATE DATABASE hp_patient_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci',
    "GRANT ALL PRIVILEGES ON hp_patient_test.* TO 'hp'@'127.0.0.1'",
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
