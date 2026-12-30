import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { pageTitle } from '../layout/navigation';
import {
  inertPreview,
  mailTemplateAuditLines,
  mailTemplatePath,
  mailTemplateState,
} from './mail-template';

const event = { id: 1, actor: 'Verwaltung', at: '2026-12-30T10:00:00.000Z' };

describe('E-Mail-Vorlagen', () => {
  it('liegt unter Vorlagen', () => {
    assert.equal(pageTitle(mailTemplatePath('invoice')), 'E-Mail-Vorlage bearbeiten');
    assert.equal(mailTemplateState(true).label, 'Angepasst');
    assert.equal(mailTemplateState(false).label, 'Standard');
  });

  it('beschreibt Änderungen und Zurücksetzen', () => {
    assert.deepEqual(
      mailTemplateAuditLines({
        ...event,
        before: { subject: 'Alt', closing: 'Ende', customized: false },
        after: { subject: 'Neu', closing: '', customized: true },
      }),
      ['Betreff: Alt → Neu', 'Weiterer Text: Ende → leer'],
    );
    assert.deepEqual(
      mailTemplateAuditLines({
        ...event,
        before: { customized: true },
        after: { customized: false },
      }),
      ['Auf Standard zurückgesetzt'],
    );
  });

  it('macht Links in der Vorschau inaktiv', () => {
    assert.match(inertPreview('<head></head>'), /pointer-events:none/);
  });
});
