import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fieldsError, pdfEmbedUrl, type CheckedField } from './pdf-embed';

const field = (label: string, patch: Partial<CheckedField> = {}): CheckedField => ({
  label,
  select: false,
  validity: { valid: false, valueMissing: true },
  ...patch,
});

describe('PDF-Ansicht', () => {
  it('öffnet ohne Seitenleiste und auf Breite skaliert', () => {
    assert.equal(
      pdfEmbedUrl('/api/patients/1/documents/2/file?inline=1'),
      '/api/patients/1/documents/2/file?inline=1#navpanes=0&view=FitH',
    );
    assert.equal(pdfEmbedUrl('blob:http://a/b#page=2'), 'blob:http://a/b#navpanes=0&view=FitH');
  });

  it('meldet fehlende Pflichtangaben auf Deutsch', () => {
    const valid = field('Titel', { validity: { valid: true, valueMissing: false } });
    assert.equal(fieldsError([valid]), null);
    assert.equal(
      fieldsError([valid, field('Vorlage', { select: true })]),
      'Bitte im Feld „Vorlage“ einen Eintrag auswählen.',
    );
    assert.equal(fieldsError([field('Titel')]), 'Bitte das Feld „Titel“ ausfüllen.');
    assert.equal(fieldsError([field('')]), 'Bitte alle Pflichtfelder ausfüllen.');
    assert.equal(
      fieldsError([field('Menge', { validity: { valid: false, valueMissing: false } })]),
      'Die Angabe im Feld „Menge“ ist ungültig.',
    );
  });
});
