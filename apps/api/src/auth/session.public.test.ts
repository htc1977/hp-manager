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
  config: process.env.ONEX_CONFIG_PATH,
  web: process.env.ONEX_WEB_ROOT,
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
    .replace('database: onex', 'database: missing');
  writeFileSync(configPath, raw);
  mkdirSync(webRoot);
  writeFileSync(join(webRoot, 'index.html'), '<!doctype html><p>SPA-MARKER</p>');
  process.env.ONEX_CONFIG_PATH = configPath;
  process.env.ONEX_WEB_ROOT = webRoot;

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
  restore('ONEX_CONFIG_PATH', originals.config);
  restore('ONEX_WEB_ROOT', originals.web);
  restore('TZ', originals.tz);
  rmSync(scratch, { recursive: true, force: true });
});

describe('Öffentliche Session-Grenzen', () => {
  it('lässt Health offen und schützt die übrigen Routen', async () => {
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
    const healthBody = (await health.json()) as { service: string; status: string };
    assert.equal(healthBody.service, 'onex');
    assert.equal(healthBody.status, 'ok');

    const me = await fetch(`${base}/api/auth/me`);
    assert.equal(me.status, 401);

    const users = await fetch(`${base}/api/users`);
    assert.equal(users.status, 401);

    const page = await fetch(`${base}/login`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /SPA-MARKER/);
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

function setCookies(response: Response): string[] {
  return typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
}

function restore(
  name: 'ONEX_CONFIG_PATH' | 'ONEX_WEB_ROOT' | 'TZ',
  value: string | undefined,
): void {
  if (value === undefined) {
    delete process.env[name];
    return;
  }
  process.env[name] = value;
}
