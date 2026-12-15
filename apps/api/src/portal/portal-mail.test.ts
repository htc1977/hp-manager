import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  PORTAL_LOGIN_TTL_MS,
  portalAccountInviteMail,
  portalInviteMail,
  portalLoginExpiresAt,
  portalOtpMail,
  portalPageBase,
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

  it('beschreibt Konto-Einladung und Anmeldecode', () => {
    const invite = portalAccountInviteMail({
      patientName: 'Mira Holz',
      url: 'https://praxis.test/portal/einladung?token=abc',
    });
    assert.match(invite.text, /sieben Tage/);
    assert.match(invite.text, /bestätigen/);
    assert.equal(invite.text.includes('Passwort'), false);
    assert.match(invite.html, /portal\/einladung\?token=abc/);
    const code = portalOtpMail({ code: '123456', minutes: 10, debug: false });
    assert.match(code.text, /123456/);
    assert.match(code.text, /10 Minuten/);
    assert.match(code.text, /nur einmal/);
    const debug = portalOtpMail({ code: '654321', minutes: 10, debug: true });
    assert.match(debug.subject, /DEBUG/);
    assert.match(debug.text, /keine Mail an die Patientenadresse/);
  });
});
