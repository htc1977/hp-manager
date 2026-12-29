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
    const stack =
      "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";
    assert.equal(html.split(stack).length - 1, 3);
    assert.equal(html.includes('Georgia'), false);
    assert.equal(html.includes('Times New Roman'), false);
    assert.match(html, /#8a5a2a/);
  });

  it('setzt die gespeicherte Akzentfarbe in Schaltfläche und Link', () => {
    const html = wrapMailHtml(mailButton('https://praxis.test/x', 'Öffnen'), {
      practice: {
        name: 'Nordlicht',
        street: '',
        postalCode: '',
        city: '',
        email: '',
        phone: '',
      },
      logoCid: null,
      colors: {
        paper: '#e2f4eb',
        card: '#f4fff8',
        ink: '#1c1915',
        accent: '#33664d',
        line: '#c5ddd0',
      },
    });
    assert.match(html, /#33664d/);
    assert.equal(html.includes('#8a5a2a'), false);
    assert.equal(html.includes('__MAIL_'), false);
  });
});
