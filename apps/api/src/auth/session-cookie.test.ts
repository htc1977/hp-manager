import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { AppConfig } from '@hp/shared';
import {
  PORTAL_SESSION_COOKIE,
  SESSION_COOKIE,
  sessionCookieOptions,
  sessionMaxAgeMs,
} from './session.middleware';

const config = {
  auth: {
    sessionSecret: 'test-session-secret-value',
    cookieSecure: false,
    sessionTtlMinutes: 30,
    users: [],
  },
} as unknown as AppConfig;

describe('Session-Cookie', () => {
  it('ist HttpOnly, Pfad /api und SameSite=Lax', () => {
    const cookie = sessionCookieOptions(config);
    assert.equal(SESSION_COOKIE, 'hp.sid');
    assert.equal(PORTAL_SESSION_COOKIE, 'hp.portal.sid');
    assert.equal(cookie.httpOnly, true);
    assert.equal(cookie.path, '/api');
    assert.equal(cookie.sameSite, 'lax');
    assert.equal(cookie.secure, false);
    assert.equal(cookie.maxAge, sessionMaxAgeMs(30));
  });
});
