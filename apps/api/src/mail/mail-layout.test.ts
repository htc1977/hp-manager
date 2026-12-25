import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MAIL_LOGO_CID, mailButton, mailCode, wrapMailHtml } from './mail-layout';

describe('Mail-Vorlage', () => {
  it('bettet das Logo per CID ein und lässt leere Praxisangaben weg', () => {
    const html = wrapMailHtml('<p>Inhalt</p>', {
      practice: {
        name: 'Nordlicht',
        street: 'Weg 1',
        postalCode: '12345',
        city: 'Ort',
        email: '',
        phone: '030 1',
      },
      logoCid: MAIL_LOGO_CID,
    });
    assert.match(html, /cid:praxis-logo/);
    assert.match(html, /Nordlicht/);
    assert.match(html, /Weg 1/);
    assert.match(html, /Telefon 030 1/);
    assert.equal(html.includes('mailto:'), false);
    assert.match(html, /Inhalt/);
  });

  it('zeigt ohne Logo den Praxisnamen und setzt Schaltfläche plus Code', () => {
    const html = wrapMailHtml(
      `${mailButton('https://praxis.test/x', 'Öffnen')}${mailCode('123456', 'Gilt 10 Minuten.')}`,
      {
        practice: {
          name: '',
          street: '',
          postalCode: '',
          city: '',
          email: '',
          phone: '',
        },
        logoCid: null,
      },
    );
    assert.match(html, />Praxis</);
    assert.equal(html.includes('cid:'), false);
    assert.match(html, /Öffnen/);
    assert.match(html, /123456/);
    assert.match(html, /Gilt 10 Minuten/);
  });
});
