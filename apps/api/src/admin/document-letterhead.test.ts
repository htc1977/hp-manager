import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  defaultDocumentLetterhead,
  defaultDocumentSpacing,
  documentLetterheadError,
  documentPageSizeMm,
} from '@hp/shared';

describe('Briefpapier', () => {
  it('nimmt die Voreinstellung an und lehnt eine fremde Größe ab', () => {
    assert.equal(documentLetterheadError(defaultDocumentLetterhead('letter')), null);
    assert.equal(documentLetterheadError(defaultDocumentLetterhead('prescription')), null);
    assert.equal(documentPageSizeMm(defaultDocumentLetterhead('letter')).widthMm, 210);
    assert.equal(documentPageSizeMm(defaultDocumentLetterhead('prescription')).widthMm, 148);
    const letter = defaultDocumentLetterhead('letter');
    const spacing = defaultDocumentSpacing({ widthMm: 210, heightMm: 297 });
    assert.equal(letter.contentTopFirstMm, spacing.contentTopFirstMm);
    assert.equal(letter.marginLeftMm, spacing.marginLeftMm);
    assert.match(
      documentLetterheadError({
        ...letter,
        pageSize: 'a6',
      }) ?? '',
      /Formatgröße/,
    );
    assert.match(
      documentLetterheadError({
        ...defaultDocumentLetterhead('prescription'),
        pageSize: 'custom',
        customWidthMm: 20,
        customHeightMm: 80,
      }) ?? '',
      /50 und 420/,
    );
    assert.equal(
      documentLetterheadError({
        ...defaultDocumentLetterhead('prescription'),
        pageSize: 'custom',
        customWidthMm: 120,
        customHeightMm: 80,
        ...defaultDocumentSpacing({ widthMm: 120, heightMm: 80 }),
      }),
      null,
    );
    assert.match(
      documentLetterheadError({
        ...letter,
        contentTopFirstMm: 280,
      }) ?? '',
      /Inhaltsbeginn|Platz/,
    );
  });
});
