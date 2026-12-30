import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  ApiError,
  SESSION_EXPIRED_MESSAGE,
  api,
  apiBlob,
  isStaffSessionPath,
  onSessionExpired,
  sessionFetch,
} from '../api';
import { loginPath, safeReturnPath } from './return-path';

const realFetch = globalThis.fetch;

function respond(status: number, message?: string) {
  globalThis.fetch = async () =>
    new Response(message === undefined ? null : JSON.stringify({ message }), { status });
}

async function failure(call: Promise<unknown>): Promise<ApiError> {
  try {
    await call;
  } catch (error) {
    assert.ok(error instanceof ApiError);
    return error;
  }
  throw new Error('Der Aufruf hätte scheitern müssen.');
}

afterEach(() => {
  globalThis.fetch = realFetch;
  onSessionExpired(() => undefined)();
});

describe('Abgelaufene Anmeldung', () => {
  it('meldet 401 eines geschützten Aufrufs einmal und ersetzt die englische Meldung', async () => {
    let calls = 0;
    onSessionExpired(() => (calls += 1));
    respond(401, 'Unauthorized');
    const [first, second] = await Promise.all([
      failure(api('/api/sessions?page=1')),
      failure(apiBlob('/api/invoices/1/pdf')),
    ]);
    assert.equal(calls, 1);
    for (const error of [first, second]) {
      assert.equal(error.status, 401);
      assert.equal(error.message, SESSION_EXPIRED_MESSAGE);
    }
  });

  it('erfasst auch Dateiabrufe der Dokumentansicht', async () => {
    let calls = 0;
    onSessionExpired(() => (calls += 1));
    respond(401);
    assert.equal((await sessionFetch('/api/documents/3/file')).status, 401);
    assert.equal(calls, 1);
  });

  it('lässt Anmeldung, Portal und Download unberührt', async () => {
    let calls = 0;
    onSessionExpired(() => (calls += 1));
    respond(401, 'Der Code ist falsch.');
    for (const path of [
      '/api/auth/login',
      '/api/auth/login/otp',
      '/api/auth/password-reset/confirm',
      '/api/portal/me',
      '/api/download/abc/verify',
    ]) {
      assert.equal((await failure(api(path))).message, 'Der Code ist falsch.');
    }
    respond(401, 'Unauthorized');
    assert.doesNotMatch((await failure(api('/api/portal/invoices'))).message, /Unauthorized/);
    assert.equal(calls, 0);
  });

  it('erkennt geschützte Pfade', () => {
    for (const path of ['/api/auth/me', '/api/auth/otp/confirm', '/api/admin/branding']) {
      assert.equal(isStaffSessionPath(path), true, path);
    }
    for (const path of ['/api/portal', '/api/branding/logo', 'blob:http://x/1']) {
      assert.equal(isStaffSessionPath(path), false, path);
    }
  });

  it('ignoriert andere Fehler und verspätete Antworten einer früheren Anmeldung', async () => {
    let calls = 0;
    onSessionExpired(() => (calls += 1));
    respond(403, 'Kein Zugriff.');
    assert.equal((await failure(api('/api/users'))).message, 'Kein Zugriff.');

    let release: (response: Response) => void = () => undefined;
    globalThis.fetch = () => new Promise((resolve) => (release = resolve));
    const late = failure(api('/api/patients'));
    onSessionExpired(() => (calls += 1));
    release(new Response(null, { status: 401 }));
    await late;
    assert.equal(calls, 0);
  });
});

describe('Rücksprung nach der Anmeldung', () => {
  it('behält Pfad, Parameter und Anker', () => {
    const location = { pathname: '/rechnungen', search: '?payment=open&q=M%C3%BCller', hash: '' };
    const login = loginPath(location);
    assert.ok(login.startsWith('/login?next=%2Frechnungen%3F'));
    const next = new URLSearchParams(login.split('?')[1]).get('next');
    assert.equal(safeReturnPath(next), '/rechnungen?payment=open&q=M%C3%BCller');
    assert.equal(safeReturnPath('/patienten/4#sitzungen'), '/patienten/4#sitzungen');
  });

  it('hängt für die Übersicht kein Ziel an', () => {
    assert.equal(loginPath({ pathname: '/', search: '', hash: '' }), '/login');
  });

  it('weist externe und ungeeignete Ziele ab', () => {
    for (const value of [
      null,
      '',
      'sitzungen',
      'https://example.org',
      'javascript:alert(1)',
      '//example.org',
      '/\\example.org',
      '/\t/example.org',
      '/..//example.org',
      '/%2F%2Fexample.org',
      '/%5Cexample.org',
      '/%E0%A4%A',
      '/login?next=/sitzungen',
      '/LOGIN',
      '/portal/anamnesen/1',
      '/api/auth/me',
    ]) {
      assert.equal(safeReturnPath(value), null, String(value));
    }
  });
});
