import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CONTENT_SECURITY_POLICY, SECURITY_HEADERS } from './security-headers';

describe('Sicherheits-Header', () => {
  it('setzt nosniff, Referrer-Policy, Frame-Schutz und eine CSP eigener Quellen', () => {
    assert.equal(SECURITY_HEADERS['X-Content-Type-Options'], 'nosniff');
    assert.equal(SECURITY_HEADERS['Referrer-Policy'], 'no-referrer');
    assert.equal(SECURITY_HEADERS['X-Frame-Options'], 'SAMEORIGIN');
    assert.match(CONTENT_SECURITY_POLICY, /default-src 'self'/);
    assert.match(CONTENT_SECURITY_POLICY, /frame-ancestors 'self'/);
    assert.match(CONTENT_SECURITY_POLICY, /worker-src 'self' blob:/);
    assert.match(CONTENT_SECURITY_POLICY, /img-src 'self' data: blob:/);
    assert.match(CONTENT_SECURITY_POLICY, /frame-src 'self' blob:/);
    assert.match(CONTENT_SECURITY_POLICY, /script-src 'self' 'wasm-unsafe-eval'/);
    assert.equal(CONTENT_SECURITY_POLICY.includes("'unsafe-eval'"), false);
    assert.equal(CONTENT_SECURITY_POLICY.includes('upgrade-insecure-requests'), false);
  });
});
