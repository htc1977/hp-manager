import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, describe, it } from 'node:test';
import {
  contrastRatio,
  DEFAULT_BRANDING_COLORS,
  readableTextColor,
  type BrandingSettings,
  type PublicBranding,
  type RoleItem,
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

const squareSvg = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#8a5a2a"/></svg>',
);
const inkscapeLogo = readFileSync(fileURLToPath(new URL('./fixtures/Logo.svg', import.meta.url)));
const pngLogo = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const webpLogo = Buffer.from(
  'UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=',
  'base64',
);
const wideSvg = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="32" viewBox="0 0 80 32"><rect width="80" height="32" fill="#8a5a2a"/></svg>',
);

let app: INestApplication;
let base: string;
let scratch: string;
let prisma: PrismaClient;

before(async () => {
  provisionDatabase();
  scratch = mkdtempSync(join(tmpdir(), 'hp-branding-'));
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
  database: hp_branding_test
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

describe('Logo, Icon und Anwendungsname', () => {
  it('liefert ohne Upload den Standardnamen und lehnt Ungültiges ab', async () => {
    const branding = await fetch(`${base}/api/branding`);
    assert.equal(branding.status, 200);
    const pub = (await branding.json()) as PublicBranding;
    assert.equal(pub.appTitle, 'Praxisverwaltung');
    assert.equal(pub.logoPresent, false);

    const cookie = await adminCookie();
    const invalid = await upload(
      '/api/admin/branding/logo',
      cookie,
      Buffer.from('kein bild'),
      'logo.txt',
    );
    assert.equal(invalid.status, 422);
    const message = ((await invalid.json()) as { message: string }).message;
    assert.match(message, /SVG, PNG und WebP/);

    const scripted = await upload(
      '/api/admin/branding/logo',
      cookie,
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
      'logo.svg',
    );
    assert.equal(scripted.status, 422);
    assert.match(((await scripted.json()) as { message: string }).message, /Skript/);

    const denied = await fetch(`${base}/api/admin/branding`);
    assert.equal(denied.status, 401);
  });

  it('speichert Logo, Name und quadratisches Icon und behält sie nach dem Lesen', async () => {
    const cookie = await adminCookie();
    const inkscape = await upload('/api/admin/branding/logo', cookie, inkscapeLogo, 'Logo.svg');
    assert.equal(inkscape.status, 201);
    assert.equal(((await inkscape.json()) as BrandingSettings).logoPresent, true);
    const storedInkscape = await fetch(`${base}/api/branding/logo`);
    assert.equal(storedInkscape.status, 200);
    assert.equal(Buffer.from(await storedInkscape.arrayBuffer()).equals(inkscapeLogo), true);

    const pngUpload = await upload('/api/admin/branding/logo', cookie, pngLogo, 'logo.png');
    assert.equal(pngUpload.status, 201);
    const webpUpload = await upload('/api/admin/branding/logo', cookie, webpLogo, 'logo.webp');
    assert.equal(webpUpload.status, 201);

    const logo = await upload('/api/admin/branding/logo', cookie, wideSvg, 'logo.svg');
    assert.equal(logo.status, 201);
    const afterLogo = (await logo.json()) as BrandingSettings;
    assert.equal(afterLogo.logoPresent, true);
    assert.equal(afterLogo.iconPresent, true);
    assert.equal(afterLogo.iconFromLogo, true);

    const storedLogo = await fetch(`${base}/api/branding/logo`);
    assert.equal(storedLogo.status, 200);
    assert.equal(Buffer.from(await storedLogo.arrayBuffer()).equals(wideSvg), true);
    assert.equal(readFileSync(join(scratch, 'data', 'branding', 'logo.svg')).equals(wideSvg), true);

    const named = await send('/api/admin/branding', cookie, 'PUT', { appTitle: 'Lindenpraxis' });
    assert.equal(named.status, 200);
    assert.equal(((await named.json()) as BrandingSettings).appTitle, 'Lindenpraxis');
    const pub = (await (await fetch(`${base}/api/branding`)).json()) as PublicBranding;
    assert.equal(pub.appTitle, 'Lindenpraxis');
    assert.equal(pub.logoPresent, true);

    const icon = await upload('/api/admin/branding/icon', cookie, squareSvg, 'icon.svg');
    assert.equal(icon.status, 201);
    const afterIcon = (await icon.json()) as BrandingSettings;
    assert.equal(afterIcon.iconPresent, true);
    assert.equal(afterIcon.iconFromLogo, false);
    const favicon = await fetch(`${base}/api/branding/icon-file/favicon.ico`);
    assert.equal(favicon.status, 200);
    const ico = Buffer.from(await favicon.arrayBuffer());
    assert.equal(ico.readUInt16LE(2), 1);
    const png = await fetch(`${base}/favicon.ico`);
    assert.equal(png.status, 200);

    const again = (await (
      await fetch(`${base}/api/admin/branding`, { headers: { cookie: pair(cookie) } })
    ).json()) as BrandingSettings;
    assert.equal(again.appTitle, 'Lindenpraxis');
    assert.equal(again.logoPresent, true);
    assert.equal(again.iconPresent, true);

    const roles = (await (
      await fetch(`${base}/api/roles`, { headers: { cookie: pair(cookie) } })
    ).json()) as RoleItem[];
    const assistant = roles.find((role) => role.key === 'assistent');
    assert.ok(assistant);
    const created = await send('/api/users', cookie, 'POST', {
      username: 'assistenz',
      displayName: 'Assistenz',
      email: 'assistenz@praxis.test',
      password: 'assistenz-passwort',
      passwordRepeat: 'assistenz-passwort',
      roleId: assistant.id,
    });
    assert.equal(created.status, 201);
    const assistCookie = await login('assistenz', 'assistenz-passwort');
    const forbidden = await send('/api/admin/branding', assistCookie, 'PUT', {
      appTitle: 'Fremd',
    });
    assert.equal(forbidden.status, 403);
  });

  it('ergänzt bestehende Farben um die Standardwerte und speichert die neuen Farben', async () => {
    await prisma.$executeRaw`DELETE FROM app_setting`;
    await prisma.$executeRaw`INSERT INTO app_setting (singleton, color_accent) VALUES (1, '#123456')`;
    const read = async () =>
      ((await (await fetch(`${base}/api/branding`)).json()) as PublicBranding).colors;
    const before = await read();
    assert.deepEqual(before, { ...DEFAULT_BRANDING_COLORS, accent: '#123456' });
    assert.equal(before.danger, '#8d3b32');
    assert.equal(before.input, '#ffffff');

    const cookie = await adminCookie();
    const next = { ...before, danger: '#aa0000', input: '#202020', secondary: '#ddeeff' };
    const saved = await send('/api/admin/branding/colors', cookie, 'PUT', { colors: next });
    assert.equal(saved.status, 200, await saved.clone().text());
    assert.deepEqual(await read(), next);

    const invalid = await send('/api/admin/branding/colors', cookie, 'PUT', {
      colors: { ...next, danger: 'rot' },
    });
    assert.equal(invalid.status >= 400, true);
  });

  it('wählt auf hellen und dunklen Farben eine lesbare Textfarbe', () => {
    assert.equal(readableTextColor(DEFAULT_BRANDING_COLORS.danger), '#ffffff');
    assert.equal(readableTextColor('#ffffff', '#1c1915'), '#1c1915');
    assert.equal(readableTextColor('#ffe066'), '#1c1915');
    assert.equal(readableTextColor('#101010', '#1c1915'), '#ffffff');
    for (const background of ['#777777', '#808080', '#e02020', '#0088cc', '#00aa00']) {
      assert.ok(contrastRatio(readableTextColor(background), background) >= 4.5, background);
    }
  });
});

function provisionDatabase(): void {
  const sql = [
    "CREATE USER IF NOT EXISTS 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    "ALTER USER 'hp'@'127.0.0.1' IDENTIFIED BY 'hp-local-dev'",
    'DROP DATABASE IF EXISTS hp_branding_test',
    'CREATE DATABASE hp_branding_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci',
    "GRANT ALL PRIVILEGES ON hp_branding_test.* TO 'hp'@'127.0.0.1'",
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
  assert.equal(response.status, 200, await response.clone().text());
  const cookie = setCookies(response).find((line) => line.startsWith(`${SESSION_COOKIE}=`));
  assert.ok(cookie);
  return cookie;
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
