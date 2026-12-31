import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  LoginThrottle,
  PORTAL_CODE_COOLDOWN_MS,
  STAFF_IP_ATTEMPTS,
  STAFF_LOGIN_ATTEMPTS,
  STAFF_LOGIN_LOCK_MS,
  portalCodeOnCooldown,
} from './login-throttle';

describe('Anmeldesperre', () => {
  it('sperrt nach fünf Fehlversuchen und lässt die Sperre nach der Frist fallen', () => {
    const throttle = new LoginThrottle();
    const start = 1_000_000;
    for (let attempt = 0; attempt < STAFF_LOGIN_ATTEMPTS; attempt += 1) {
      assert.equal(throttle.staffBlocked('Admin', '10.0.0.1', start), false);
      throttle.staffFailed('Admin', '10.0.0.1', start);
    }
    assert.equal(throttle.staffBlocked('admin', '10.0.0.2', start + 1), true);
    assert.equal(throttle.staffBlocked('admin', '10.0.0.2', start + STAFF_LOGIN_LOCK_MS), false);
  });

  it('setzt den Zähler des Benutzernamens nach Erfolg zurück', () => {
    const throttle = new LoginThrottle();
    for (let attempt = 0; attempt < STAFF_LOGIN_ATTEMPTS - 1; attempt += 1) {
      throttle.staffFailed('praxis', '10.0.0.1', 50);
    }
    throttle.staffSucceeded('praxis');
    assert.equal(throttle.staffBlocked('praxis', '10.0.0.1', 51), false);
    throttle.staffFailed('praxis', '10.0.0.1', 52);
    assert.equal(throttle.staffBlocked('praxis', '10.0.0.1', 53), false);
  });

  it('sperrt eine Absenderadresse nach vielen Fehlversuchen verschiedener Konten', () => {
    const throttle = new LoginThrottle();
    for (let attempt = 0; attempt < STAFF_IP_ATTEMPTS; attempt += 1) {
      throttle.staffFailed(`konto${attempt}`, '10.0.0.9', 80);
    }
    assert.equal(throttle.staffBlocked('anderes', '10.0.0.9', 81), true);
    assert.equal(throttle.staffBlocked('anderes', '10.0.0.8', 81), false);
  });

  it('hält unbekannte Portal-Adressen in derselben Sperrzeit wie bekannte', () => {
    const throttle = new LoginThrottle();
    throttle.portalUnknownRecord('niemand@praxis.test', 1000);
    assert.equal(throttle.portalUnknownBlocked('niemand@praxis.test', 1000 + 1), 'cooldown');
    assert.equal(
      throttle.portalUnknownBlocked('niemand@praxis.test', 1000 + PORTAL_CODE_COOLDOWN_MS),
      null,
    );
    assert.equal(portalCodeOnCooldown(new Date(1000), new Date(1000 + 1)), true);
    assert.equal(
      portalCodeOnCooldown(new Date(1000), new Date(1000 + PORTAL_CODE_COOLDOWN_MS)),
      false,
    );
  });
});
