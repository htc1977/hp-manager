import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import { createApplication } from '../create-application';
import { SESSION_COOKIE } from './session.middleware';

const example = resolve(process.cwd(), '../../config/config.example.yaml');
const originals = {
  config: process.env.HP_CONFIG_PATH,
  web: process.env.HP_WEB_ROOT,
  tz: process.env.TZ,
};
let app: INestApplication;
let base: string;
let scratch: string;

before(async () => {
  scratch = mkdtempSync(join(tmpdir(), 'hp-auth-public-'));
  const configPath = join(scratch, 'config.yaml');
  const webRoot = join(scratch, 'web');
  const raw = readFileSync(example, 'utf8')
    .replace('host: CHANGE_ME', 'host: 127.0.0.1')
    .replace('user: CHANGE_ME', 'user: nobody')
    .replace('password: CHANGE_ME', 'password: nobody')
    .replace('database: hp', 'database: missing');
  writeFileSync(configPath, raw);
  mkdirSync(webRoot);
  writeFileSync(join(webRoot, 'index.html'), '<!doctype html><p>SPA-MARKER</p>');
  writeFileSync(join(webRoot, 'app.js'), 'console.log("hp");');
  process.env.HP_CONFIG_PATH = configPath;
  process.env.HP_WEB_ROOT = webRoot;

  const running = await createApplication(false);
  app = running.app;
  await app.listen(0, '127.0.0.1');
  const address = app.getHttpServer().address();
  if (!address || typeof address === 'string') {
    throw new Error('Testserver hat keinen Port');
  }
  base = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await app.close();
  restore('HP_CONFIG_PATH', originals.config);
  restore('HP_WEB_ROOT', originals.web);
  restore('TZ', originals.tz);
  rmSync(scratch, { recursive: true, force: true });
});

describe('Öffentliche Session-Grenzen', () => {
  it('lässt Health offen und schützt die übrigen Routen', async () => {
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
    const healthBody = (await health.json()) as { service: string; status: string };
    assert.equal(healthBody.service, 'hp');
    assert.equal(healthBody.status, 'ok');

    const me = await fetch(`${base}/api/auth/me`);
    assert.equal(me.status, 401);

    const users = await fetch(`${base}/api/users`);
    assert.equal(users.status, 401);

    const page = await fetch(`${base}/login`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /SPA-MARKER/);
    assertSecurityHeaders(page);
    assertSecurityHeaders(health);

    const script = await fetch(`${base}/app.js`);
    assert.equal(script.status, 200);
    assertSecurityHeaders(script);
  });

  it('setzt bei abgelehnter Anmeldung kein Session-Cookie', async () => {
    const denied = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'falsch' }),
    });
    assert.equal(denied.status, 401);
    const body = await denied.text();
    assert.equal(body.includes('falsch'), false);
    assert.equal(
      setCookies(denied).some((line) => line.startsWith(`${SESSION_COOKIE}=`)),
      false,
    );
  });
});

function assertSecurityHeaders(response: Response): void {
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(response.headers.get('x-frame-options'), 'SAMEORIGIN');
  const csp = response.headers.get('content-security-policy') ?? '';
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /frame-ancestors 'self'/);
  assert.match(csp, /worker-src 'self' blob:/);
}

function setCookies(response: Response): string[] {
  return typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
}

function restore(name: 'HP_CONFIG_PATH' | 'HP_WEB_ROOT' | 'TZ', value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name];
    return;
  }
  process.env[name] = value;
}
