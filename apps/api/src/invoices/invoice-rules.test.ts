import assert from 'node:assert/strict';
import { SESSION_CONTENT_MAX, displayHoursDe, invoiceRecipient } from '@hp/shared';
import { usablePatientEmail } from '../portal/portal-mail';
import { load } from 'js-yaml';
import { describe, it } from 'node:test';
import { embedFacturXXml } from './embed-factur-x';
import { buildFacturX, FACTURX_EN16931_GUIDELINE } from './factur-x';
import { cancellationMail } from './invoice-mail';
import { renderInvoicePdf } from './invoice-pdf';
import { invoiceYaml } from './invoice-yaml';
import {
  LINE_TEXT_MAX,
  billableExcerpt,
  displayHours,
  giroCodeText,
  hoursQuantity,
  lastSentAt,
  negateInvoice,
  normalizeDecimal,
  plainLineText,
  priceInvoice,
  sessionLineDraft,
  sessionPositionText,
  type PricedInvoice,
} from './invoice-rules';

const openVat = { smallBusiness: false, allowPositionVat: true };

const plain = (text: string) => plainLineText({ text, textMarkdown: true });

describe('Dezimaltrennzeichen', () => {
  it('nimmt Komma und Tausenderpunkte', () => {
    assert.equal(normalizeDecimal('90,00'), '90.00');
    assert.equal(normalizeDecimal('1.250,5'), '1250.5');
    assert.equal(normalizeDecimal('12.5'), '12.5');
  });

  it('rechnet einen Preis mit Komma', () => {
    const priced = priceInvoice(
      [
        {
          text: 'Behandlung',
          quantity: '1,5',
          unit: 'Stück',
          unitPrice: '90,00',
          vat: false,
          sessionNoteId: null,
        },
      ],
      openVat,
    );
    assert.equal(typeof priced, 'object');
    if (typeof priced === 'string') return;
    assert.equal(priced.grossAmount, '135.00');
  });

  it('rechnet vorbelegte Preise mit Komma', () => {
    const flat = displayHoursDe('120.00');
    const hourly = displayHoursDe('95.00');
    assert.equal(flat, '120,00');
    assert.equal(hourly, '95,00');
    const priced = priceInvoice(
      [
        {
          text: 'Pauschal',
          ...sessionLineDraft('flat', 50),
          unitPrice: flat,
          vat: false,
          sessionNoteId: 1,
        },
        {
          text: 'Nach Zeit',
          ...sessionLineDraft('time', 50),
          unitPrice: hourly,
          vat: false,
          sessionNoteId: 2,
        },
      ],
      openVat,
    ) as PricedInvoice;
    assert.equal(priced.lines[0]?.lineNet, '120.00');
    assert.equal(priced.lines[1]?.lineNet, '78.85');
    assert.equal(priced.grossAmount, '198.85');
  });
});

describe('Rechnungssummen', () => {
  it('rechnet gemischte Positionen je Steuersatz', () => {
    const priced = priceInvoice(
      [
        {
          text: 'Behandlung',
          quantity: '1',
          unit: 'Stück',
          unitPrice: '100.00',
          vat: false,
          sessionNoteId: null,
        },
        {
          text: 'Öl',
          quantity: '2',
          unit: 'Stück',
          unitPrice: '10.00',
          vat: true,
          sessionNoteId: null,
        },
      ],
      openVat,
    ) as PricedInvoice;
    assert.equal(priced.exemptNet, '100.00');
    assert.equal(priced.taxableNet, '20.00');
    assert.equal(priced.vatAmount, '3.80');
    assert.equal(priced.grossAmount, '123.80');
    assert.match(priced.taxNote, /§ 4 Nr\. 14/);
    assert.match(priced.taxNote, /19 %/);
  });

  it('lehnt MwSt. im Kleingewerbe ab', () => {
    const priced = priceInvoice(
      [
        {
          text: 'Ware',
          quantity: '1',
          unit: 'Stück',
          unitPrice: '10.00',
          vat: true,
          sessionNoteId: null,
        },
      ],
      { smallBusiness: true, allowPositionVat: false },
    );
    assert.equal(typeof priced, 'string');
  });

  it('übernimmt Dauer und Text einer Sitzung', () => {
    const text = sessionPositionText({
      date: '2026-06-01',
      durationMinutes: 50,
      content: '## Befund\n\nWärmflasche',
    });
    assert.match(text, /01\.06\.2026/);
    assert.match(text, /50 Min/);
    assert.match(text, /Wärmflasche/);
  });

  it('entfernt im Sitzungstext nur Markdown-Syntax', () => {
    assert.equal(plain('Testsitzung #106 Rundung'), 'Testsitzung #106 Rundung');
    assert.equal(plain('#106 Rundung, Nr. #3'), '#106 Rundung, Nr. #3');
    assert.equal(plain('# Überschrift'), 'Überschrift');
    assert.equal(plain('Text\n### **fett** und _kursiv_'), 'Text\n\nfett und kursiv');
    assert.equal(plain('> Zitat\n* *Punkt* [Link](https://example.org)'), 'Zitat\n\n• Punkt Link');
    const literal = 'a_b_c, 2 * 3, 2*3, Wert > 5 [offen]';
    assert.equal(plain(literal), literal);
  });

  it('wandelt die Ausgabe des Editors in reinen Text', () => {
    // Ausgabe des Editors.
    const cases: [string, string][] = [
      [String.raw`\*Stern\* und \_Unterstrich\_`, '*Stern* und _Unterstrich_'],
      [String.raw`\# Titel`, '# Titel'],
      [String.raw`\- liste`, '- liste'],
      [String.raw`1\. liste`, '1. liste'],
      [String.raw`\> zitat`, '> zitat'],
      [String.raw`\---`, '---'],
      [String.raw`2 \* 3 = 6 & a < b`, '2 * 3 = 6 & a < b'],
      [String.raw`Wert \[offen] \<b>`, 'Wert [offen] <b>'],
      [String.raw`C:\Pfad und \\\*`, String.raw`C:\Pfad und \*`],
      [String.raw`\~~weg~~ \[x]\(javascript:alert(1))`, '~~weg~~ [x](javascript:alert(1))'],
      [
        String.raw`\*\*fett\*\* *kursiv* \[L]\(https://example.org)`,
        '**fett** kursiv [L](https://example.org)',
      ],
      [String.raw`\`code\` [Link](https://example.org)`, '`code` Link'],
      ['Wor&#x74;**(fett)**&#x65;nde', 'Wort(fett)ende'],
      ['Mehr **eins**', 'Mehr eins'],
      ['**zwei _drei_**', 'zwei drei'],
      ['**zwei**_drei_', 'zweidrei'],
      ['Siehe <https://example.org/a?b=1&c=2>', 'Siehe https://example.org/a?b=1&c=2'],
      [String.raw`x\![L](https://a.de/x_\(y\))`, 'x!L'],
      ['[L](<https://a.de/a b>)', 'L'],
    ];
    for (const [markdown, expected] of cases) assert.equal(plain(markdown), expected, markdown);
    assert.equal(plain(String.raw`\`\`\`a\`\`\` und \`\`\`b\`\`\``), '```a``` und ```b```');
    assert.equal(plain('**eins\nzwei** _drei\nvier_'), 'eins\nzwei drei\nvier');
    assert.equal(
      sessionPositionText({
        date: '2026-06-01',
        durationMinutes: 50,
        content: '## Befund\n\n- **ruhig**\n- 3\\. Sitzung \\*stabil\\*',
      }),
      'Behandlung am 01.06.2026 (50 Min.)\n\n**Befund**\n\n- **ruhig**\n- 3\\. Sitzung \\*stabil\\*',
    );
  });

  it('übernimmt den Sitzungsinhalt vollständig und begrenzt nur bearbeiteten Text', () => {
    const input = { date: '2026-06-01', durationMinutes: 50 };
    assert.equal(
      sessionPositionText({
        ...input,
        content: 'Eins **fett**\nzwei\n\nDrei [Link](https://a.de)\n\n- a\n- b',
      }),
      'Behandlung am 01.06.2026 (50 Min.)\n\nEins **fett**\nzwei\n\nDrei Link\n\n- a\n- b',
    );
    assert.equal(
      sessionPositionText({ ...input, content: '---' }),
      'Behandlung am 01.06.2026 (50 Min.)',
    );
    assert.ok(LINE_TEXT_MAX > SESSION_CONTENT_MAX);
    const draft = {
      quantity: '1',
      unit: 'Stück',
      unitPrice: '10',
      vat: false,
      sessionNoteId: null,
    };
    for (const content of ['ä'.repeat(SESSION_CONTENT_MAX), '**ä** ö\n'.repeat(2500).trim()]) {
      const text = sessionPositionText({ ...input, content });
      assert.ok(text.endsWith(content));
      const priced = priceInvoice([{ ...draft, text }], openVat) as PricedInvoice;
      assert.equal(priced.lines[0]?.text, text);
      assert.equal(priced.lines[0]?.textMarkdown, true);
    }
    assert.equal(
      typeof priceInvoice([{ ...draft, text: 'a'.repeat(LINE_TEXT_MAX) }], openVat),
      'object',
    );
    const tooLong = 'a'.repeat(LINE_TEXT_MAX + 1);
    assert.equal(typeof priceInvoice([{ ...draft, text: tooLong }], openVat), 'string');
    assert.equal(typeof priceInvoice([{ ...draft, text: '---' }], openVat), 'string');
    assert.equal(
      typeof priceInvoice([{ ...draft, text: tooLong, unchangedProposal: true }], openVat),
      'object',
    );
  });

  it('schreibt in Factur-X und YAML reinen Text mit Umbrüchen und Listenpunkten', () => {
    const text = 'Kopf\n\n**fett** und *kursiv*\nweiter\n\n- eins\n- zwei';
    const expected = 'Kopf\n\nfett und kursiv\nweiter\n\n• eins\n• zwei';
    const priced = priceInvoice(
      [{ text, quantity: '1', unit: 'Stück', unitPrice: '10', vat: false, sessionNoteId: null }],
      openVat,
    ) as PricedInvoice;
    const address = { street: 'Weg 1', postalCode: '10115', city: 'Berlin', email: '' };
    const common = {
      ...priced,
      number: 'RE-2026-0001',
      issuedOn: '2026-12-15',
      dueOn: '2026-12-29',
      smallBusiness: false,
      iban: '',
      bic: '',
      accountHolder: '',
      parties: {
        practice: { ...address, name: 'Praxis', phone: '' },
        patient: { ...address, name: 'Mara', salutation: '', houseNumber: '' },
      },
    };
    const cancellation = {
      originalNumber: 'RE-2025-0001',
      originalIssuedOn: '2025-12-01',
      reason: null,
    };
    for (const extra of [{}, { cancellation }]) {
      const { xml } = buildFacturX({ ...common, ...extra, vatId: null });
      assert.ok(xml.includes(`<ram:Name>${expected}</ram:Name>`), xml);
      const yaml = load(invoiceYaml({ ...common, ...extra, sequence: 1, title: 'T' })) as {
        items: { label: string }[];
      };
      assert.equal(yaml.items[0]?.label, expected);
    }
    const legacy = priced.lines.map((line) => ({ ...line, textMarkdown: false }));
    const { xml } = buildFacturX({ ...common, lines: legacy, cancellation, vatId: null });
    assert.ok(xml.includes(`<ram:Name>${text}</ram:Name>`));
  });

  it('baut einen GiroCode nur mit Bankdaten und Betrag', () => {
    const text = giroCodeText({
      bic: 'COBADEFFXXX',
      accountHolder: 'Praxis Nord',
      iban: 'DE89370400440532013000',
      grossAmount: '123.80',
      reference: 'RE-2026-0001',
    });
    assert.ok(text);
    assert.match(text, /^BCD\n002\n1\nSCT\n/);
    assert.match(text ?? '', /EUR123\.80/);
    assert.equal(
      giroCodeText({
        bic: '',
        accountHolder: 'Praxis',
        iban: '',
        grossAmount: '10.00',
        reference: 'RE-2026-0001',
      }),
      null,
    );
  });

  it('schreibt Factur-X mit steuerfreier und steuerpflichtiger Position', async () => {
    const priced = priceInvoice(
      [
        {
          text: 'Behandlung',
          quantity: '1',
          unit: 'Min.',
          unitPrice: '80.00',
          vat: false,
          sessionNoteId: 4,
        },
        {
          text: 'Öl',
          quantity: '1',
          unit: 'Stück',
          unitPrice: '10.00',
          vat: true,
          sessionNoteId: null,
        },
      ],
      openVat,
    ) as PricedInvoice;
    const built = buildFacturX({
      number: 'RE-2026-0001',
      issuedOn: '2026-12-15',
      dueOn: '2026-12-29',
      parties: {
        practice: {
          name: 'Praxis Nord',
          street: 'Waldweg 1',
          postalCode: '10115',
          city: 'Berlin',
          email: '',
          phone: '',
        },
        patient: {
          name: 'Mara Feld',
          salutation: 'Frau',
          street: 'Lindenweg',
          houseNumber: '4',
          postalCode: '10115',
          city: 'Berlin',
          email: 'mara.feld@praxis.test',
        },
      },
      lines: priced.lines,
      exemptNet: priced.exemptNet,
      taxableNet: priced.taxableNet,
      vatAmount: priced.vatAmount,
      grossAmount: priced.grossAmount,
      smallBusiness: false,
      iban: 'DE89370400440532013000',
      bic: 'COBADEFFXXX',
      accountHolder: 'Praxis Nord',
      vatId: null,
    });
    assert.deepEqual(built.problems, []);
    assert.match(built.xml, new RegExp(FACTURX_EN16931_GUIDELINE));
    assert.match(built.xml, /<ram:CategoryCode>E<\/ram:CategoryCode>/);
    assert.match(built.xml, /<ram:CategoryCode>S<\/ram:CategoryCode>/);
    assert.match(built.xml, /unitCode="MIN"/);
    assert.match(built.xml, /91\.90/);
    const visual = await renderInvoicePdf({
      number: 'RE-2026-0001',
      title: 'Behandlung',
      issuedOn: '2026-12-15',
      dueOn: '2026-12-29',
      parties: {
        practice: {
          name: 'Praxis Nord',
          street: 'Waldweg 1',
          postalCode: '10115',
          city: 'Berlin',
          email: '',
          phone: '',
        },
        patient: {
          name: 'Mara Feld',
          salutation: 'Frau',
          street: 'Lindenweg',
          houseNumber: '4',
          postalCode: '10115',
          city: 'Berlin',
          email: 'mara.feld@praxis.test',
        },
      },
      lines: priced.lines,
      exemptNet: priced.exemptNet,
      taxableNet: priced.taxableNet,
      vatAmount: priced.vatAmount,
      grossAmount: priced.grossAmount,
      taxNote: priced.taxNote,
      giroText: null,
      vatId: '',
    });
    const embedded = await embedFacturXXml(visual, built.xml, 'Rechnung RE-2026-0001');
    assert.match(embedded.toString('latin1'), /factur-x\.xml/);
  });

  it('schreibt die Stornorechnung mit negativen Beträgen in Factur-X und Mail', () => {
    const priced = priceInvoice(
      [
        {
          text: 'Behandlung',
          quantity: '2',
          unit: 'Stück',
          unitPrice: '0.25',
          vat: false,
          sessionNoteId: null,
        },
        {
          text: 'Öl',
          quantity: '1',
          unit: 'Stück',
          unitPrice: '10.10',
          vat: true,
          sessionNoteId: null,
        },
      ],
      openVat,
    ) as PricedInvoice;
    const reversed = negateInvoice(priced);
    assert.equal(reversed.exemptNet, '-0.50');
    assert.equal(reversed.vatAmount, '-1.92');
    assert.equal(reversed.grossAmount, '-12.52');
    assert.equal(reversed.lines[0]?.unitPrice, '-0.25');
    assert.equal(reversed.lines[0]?.quantity, '2');
    const cancellation = {
      originalNumber: 'RE-2026-0001',
      originalIssuedOn: '2026-12-01',
      reason: 'A & B',
    };
    const built = buildFacturX({
      ...reversed,
      number: 'RE-2026-0002',
      issuedOn: '2026-12-15',
      dueOn: '2026-12-15',
      parties: {
        practice: {
          name: 'Praxis Nord',
          street: 'Waldweg 1',
          postalCode: '10115',
          city: 'Berlin',
          email: '',
          phone: '',
        },
        patient: {
          name: 'Mara Feld',
          salutation: 'Frau',
          street: 'Lindenweg',
          houseNumber: '4',
          postalCode: '10115',
          city: 'Berlin',
          email: 'mara.feld@praxis.test',
        },
      },
      smallBusiness: false,
      iban: null,
      bic: null,
      accountHolder: null,
      vatId: null,
      cancellation,
    });
    assert.match(built.xml, /<ram:TypeCode>384<\/ram:TypeCode>/);
    assert.match(built.xml, /<ram:ChargeAmount>0\.25<\/ram:ChargeAmount>/);
    assert.match(built.xml, /unitCode="C62">-2</);
    assert.match(built.xml, /<ram:TaxBasisTotalAmount>-10\.60</);
    assert.match(built.xml, /<ram:GrandTotalAmount>-12\.52</);
    assert.match(built.xml, /<ram:IssuerAssignedID>RE-2026-0001</);
    assert.match(built.xml, /Grund: A &amp; B/);

    const mail = cancellationMail({
      patientName: 'Mara Feld',
      number: 'RE-2026-0002',
      issuedOn: '2026-12-15',
      title: 'Behandlung',
      grossAmount: reversed.grossAmount,
      url: 'https://praxis.test/rechnung/abc',
      cancellation,
    });
    assert.equal(mail.subject, 'Stornorechnung RE-2026-0002');
    assert.match(mail.text, /-12,52 €/);
    assert.match(mail.text, /Storno zu Rechnung RE-2026-0001 vom 01\.12\.2026/);
    assert.match(mail.html, /https:\/\/praxis\.test\/rechnung\/abc/);
    assert.doesNotMatch(mail.text, /Zahlbar/);
  });
});

describe('Sitzungsabrechnung', () => {
  it('rechnet 45 Minuten mit 80 Euro je Stunde auf 60 Euro', () => {
    const draft = sessionLineDraft('time', 45);
    const priced = priceInvoice(
      [
        {
          text: 'Behandlung am 17.11.2026 (45 Min.)',
          quantity: draft.quantity,
          unit: draft.unit,
          unitPrice: '80.00',
          vat: false,
          sessionNoteId: 1,
          billingMode: 'time',
          durationMinutes: 45,
        },
      ],
      openVat,
    ) as PricedInvoice;
    assert.equal(priced.lines[0]?.lineNet, '60.00');
    assert.equal(priced.grossAmount, '60.00');
  });

  it('rundet 50 Minuten mit 80 Euro je Stunde auf 66,40 Euro', () => {
    const draft = sessionLineDraft('time', 50);
    assert.equal(hoursQuantity(50), '0.83');
    assert.equal(displayHours(draft.quantity), '0.83');
    const priced = priceInvoice(
      [
        {
          text: 'Behandlung am 17.11.2026 (50 Min.)',
          quantity: draft.quantity,
          unit: draft.unit,
          unitPrice: '80,00',
          vat: false,
          sessionNoteId: 2,
          billingMode: 'time',
          durationMinutes: 50,
        },
      ],
      openVat,
    ) as PricedInvoice;
    assert.equal(priced.lines[0]?.quantity, '0.83');
    assert.equal(priced.lines[0]?.lineNet, '66.40');
    assert.equal(priced.grossAmount, '66.40');
    assert.equal(priced.lines[0]?.lineNet, (0.83 * 80).toFixed(2));
  });

  it('rundet die Stundenmenge und rechnet den Betrag daraus', () => {
    const cases: Array<[number, string, string]> = [
      [45, '0.75', '60.00'],
      [20, '0.33', '26.40'],
      [10, '0.17', '13.60'],
    ];
    for (const [minutes, quantity, net] of cases) {
      const draft = sessionLineDraft('time', minutes);
      assert.equal(draft.quantity, quantity);
      const priced = priceInvoice(
        [
          {
            text: `Behandlung (${minutes} Min.)`,
            quantity: draft.quantity,
            unit: draft.unit,
            unitPrice: '80.00',
            vat: false,
            sessionNoteId: minutes,
            billingMode: 'time',
            durationMinutes: minutes,
          },
        ],
        openVat,
      ) as PricedInvoice;
      assert.equal(priced.lines[0]?.quantity, quantity);
      assert.equal(priced.lines[0]?.lineNet, net);
      assert.equal((Number(quantity) * 80).toFixed(2), net);
    }
  });

  it('rechnet eine Sitzung pauschal mit Menge 1', () => {
    const draft = sessionLineDraft('flat', 45);
    const priced = priceInvoice(
      [
        {
          text: 'Behandlung am 17.11.2026 (45 Min.)',
          quantity: draft.quantity,
          unit: draft.unit,
          unitPrice: '95.00',
          vat: false,
          sessionNoteId: 3,
          billingMode: 'flat',
          durationMinutes: 45,
        },
      ],
      openVat,
    ) as PricedInvoice;
    assert.equal(draft.unit, 'Sitzung');
    assert.equal(priced.lines[0]?.quantity, '1');
    assert.equal(priced.grossAmount, '95.00');
  });
});

describe('Letzter Versand', () => {
  const early = new Date('2026-12-01T10:00:00Z');
  const late = new Date('2026-12-02T10:00:00Z');

  it('nimmt den neuesten Versand und übergeht andere Änderungen', () => {
    assert.equal(
      lastSentAt([
        { at: new Date(), after: { paymentStatus: 'paid' } },
        { at: late, after: { resent: true } },
        { at: early, after: { number: 'RE-1', sent: true } },
      ]),
      late,
    );
    assert.equal(lastSentAt([{ at: early, after: { number: 'RE-1', sent: true } }]), early);
  });

  it('liefert ohne Versand nichts', () => {
    assert.equal(lastSentAt([{ at: early, after: { number: 'RE-1', sent: false } }]), null);
    assert.equal(lastSentAt([{ at: early, after: null }]), null);
    assert.equal(lastSentAt([]), null);
  });

  it('wertet frühere Ausstellungen als versendet', () => {
    assert.equal(lastSentAt([{ at: early, after: { number: 'RE-1' } }]), early);
  });
});

describe('Sitzungsauswahl und Empfänger', () => {
  it('kürzt den Sitzungsinhalt auf eine Zeile ohne Markdown', () => {
    assert.equal(billableExcerpt('## Befund\n\n**ruhig** und\nwarm'), 'Befund ruhig und warm');
    const long = billableExcerpt('a'.repeat(200));
    assert.equal(long.length, 80);
    assert.ok(long.endsWith('…'));
  });

  it('prüft die Empfängeradresse wie der Versand', () => {
    assert.equal(invoiceRecipient(' a@b.de '), 'a@b.de');
    for (const value of ['', 'a@b', 'a b@c.de', 'a@b.de', `${'a'.repeat(255)}@b.de`]) {
      assert.equal(invoiceRecipient(value) !== null, usablePatientEmail(value), value);
    }
  });
});
