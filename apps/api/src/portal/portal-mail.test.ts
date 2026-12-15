import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  PORTAL_LOGIN_TTL_MS,
  portalAccountInviteMail,
  portalInviteMail,
  portalLoginExpiresAt,
  portalPageBase,
  portalPasswordResetMail,
  usablePatientEmail,
} from './portal-mail';

describe('Portal-Einladung', () => {
  it('baut den Link und prüft die Adresse', () => {
    const mail = portalInviteMail({
      patientName: 'Nora Berg',
      templateName: 'Erstgespräch',
      url: 'https://praxis.test/portal/anmelden?token=abc',
    });
    assert.equal(mail.subject, 'Ihr Anamnese-Bogen');
    assert.match(mail.text, /Nora Berg/);
    assert.match(mail.text, /Erstgespräch/);
    assert.match(mail.text, /https:\/\/praxis\.test\/portal\/anmelden\?token=abc/);
    assert.match(mail.html, /href="https:\/\/praxis\.test\/portal\/anmelden\?token=abc"/);
    assert.equal(portalPageBase('https://praxis.test'), true);
    assert.equal(portalPageBase('https://praxis.test/portal'), false);
    assert.equal(usablePatientEmail('nora.berg@praxis.test'), true);
    assert.equal(usablePatientEmail('kein-mail'), false);
    assert.equal(usablePatientEmail(''), false);
    const sent = new Date('2026-12-15T10:00:00.000Z');
    assert.equal(portalLoginExpiresAt(sent).getTime() - sent.getTime(), PORTAL_LOGIN_TTL_MS);
  });

  it('beschreibt Konto-Einladung und Passwort-Reset', () => {
    const invite = portalAccountInviteMail({
      patientName: 'Mira Holz',
      url: 'https://praxis.test/portal/einladung?token=abc',
    });
    assert.match(invite.text, /sieben Tage/);
    assert.match(invite.html, /portal\/einladung\?token=abc/);
    const reset = portalPasswordResetMail(
      'https://praxis.test/portal/passwort-zuruecksetzen?token=xyz',
    );
    assert.match(reset.text, /15 Minuten/);
    assert.match(reset.text, /token=xyz/);
  });
});
