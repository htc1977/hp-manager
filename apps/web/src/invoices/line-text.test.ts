import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { INVOICE_LINE_TEXT_MAX } from '@hp/shared';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { UnsavedGuard, hasChanged, snapshot } from '../components/unsaved-guard';
import { changeContent, contentToSave, isTooLong, openContent } from '../editor/editor-content';
import { InvoiceLineText } from './InvoiceLineText';
import {
  isUntouchedLine,
  lineTextError,
  priceUnit,
  removeLineDescription,
  roundingHint,
} from './line-text';
import { MailChoice } from './MailChoice';

const render = (text: string, markdown: boolean) =>
  renderToStaticMarkup(createElement(InvoiceLineText, { text, markdown }));

describe('Positionstext', () => {
  it('zeigt Absätze, Umbrüche, Auszeichnung und Listen', () => {
    const html = render('Kopf\n\n**fett** *kursiv*\nweiter [Link](https://a.de)\n\n- eins', true);
    assert.match(html, /<p>Kopf<\/p>/);
    assert.match(html, /<strong>fett<\/strong> <em>kursiv<\/em><br\/>\nweiter Link/);
    assert.match(html, /<ul>\n<li>eins<\/li>/);
  });

  it('führt kein HTML aus', () => {
    assert.doesNotMatch(render('a <script>alert(1)</script> <img src=x>', true), /<script|<img/);
  });

  it('lässt frühere Positionen unverändert', () => {
    assert.equal(render('# Alt **x**', false), '<td class="pre"># Alt **x**</td>');
  });

  it('prüft die Länge', () => {
    const long = 'ä'.repeat(20_040);
    const tooLong = 'a'.repeat(INVOICE_LINE_TEXT_MAX + 1);
    assert.equal(lineTextError([{ text: long }]), null);
    assert.match(
      lineTextError([{ text: long }, { text: ' ' }]) ?? '',
      /Position 2: Der Text fehlt/,
    );
    assert.match(lineTextError([{ text: tooLong }]) ?? '', /zu lang/);
    assert.equal(lineTextError([{ text: tooLong, proposal: tooLong }]), null);
    assert.equal(isTooLong(tooLong, INVOICE_LINE_TEXT_MAX, tooLong), false);
    assert.equal(isTooLong(`${tooLong}b`, INVOICE_LINE_TEXT_MAX, tooLong), true);
  });

  it('meldet Eingaben im Editor als ungespeicherte Änderung', () => {
    const draft = (text: string) => ({ lines: [{ text }] });
    const saved = snapshot(draft('- eins'));
    const opened = changeContent(openContent('- eins'), '* eins', true);
    assert.equal(hasChanged(draft(contentToSave(opened)), saved), false);
    const edited = changeContent(opened, '* **eins**', false);
    const guard = new UnsavedGuard();
    guard.mark('form', hasChanged(draft(contentToSave(edited)), saved));
    assert.equal(
      guard.shouldBlock({ pathname: '/rechnungen/neu', search: '' }, { pathname: '/', search: '' }),
      true,
    );
  });
});

describe('Rechnungsformular', () => {
  it('nennt Preiseinheit und Rundung', () => {
    assert.equal(priceUnit(null), '€');
    assert.equal(priceUnit('flat'), '€');
    assert.equal(priceUnit('time'), '€/Std.');
    assert.match(roundingHint(50), /^50 Min\. ergeben 0,83 Std\..*zwei Nachkommastellen/);
  });

  const choice = (recipient: string | null, checked: boolean) =>
    renderToStaticMarkup(
      createElement(MailChoice, {
        label: 'Per E-Mail senden',
        recipient,
        checked,
        disabled: false,
        offHint: 'Ohne E-Mail.',
        onChange: () => undefined,
      }),
    );

  it('zeigt die Empfängeradresse auch ohne Versand', () => {
    assert.match(choice('a@b.de', true), /checked=""/);
    assert.doesNotMatch(choice('a@b.de', true), /Ohne E-Mail/);
    assert.match(choice('a@b.de', false), /a@b\.de.*Ohne E-Mail/);
  });

  it('sperrt den Versand ohne gültige Adresse', () => {
    const html = choice(null, true);
    assert.match(html, /disabled=""/);
    assert.doesNotMatch(html, /checked=""/);
    assert.match(html, /keine gültige E-Mail-Adresse/);
  });
});

describe('Position entfernen', () => {
  const empty = {
    text: '',
    quantity: '1',
    unit: 'Stück',
    unitPrice: '',
    vat: false,
    sessionNoteId: null,
  };

  it('fragt nur bei einer leeren, unberührten Position nicht nach', () => {
    assert.equal(isUntouchedLine(empty), true);
    for (const change of [
      { text: 'Beratung' },
      { unitPrice: '80' },
      { quantity: '2' },
      { unit: 'Std.' },
      { vat: true },
      { sessionNoteId: 4 },
    ]) {
      assert.equal(isUntouchedLine({ ...empty, ...change }), false);
    }
  });

  it('nennt die Position und die Folge', () => {
    assert.equal(
      removeLineDescription({ ...empty, text: 'Erste\nBeratung' }, 2),
      'Position 2 „Erste Beratung“ wird mit allen Eingaben aus diesem Rechnungsentwurf entfernt.',
    );
    assert.match(
      removeLineDescription({ ...empty, sessionNoteId: 4 }, 1),
      /^Position 1 wird .*abrechenbar\.$/,
    );
    assert.match(removeLineDescription({ ...empty, text: 'a'.repeat(100) }, 1), /a{60} …“/);
  });
});
