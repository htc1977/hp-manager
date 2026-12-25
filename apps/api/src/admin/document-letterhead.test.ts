import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { defaultDocumentLetterhead, documentLetterheadError, documentPageSizeMm } from '@hp/shared';

describe('Briefpapier', () => {
  it('nimmt die Voreinstellung an und lehnt eine fremde Größe ab', () => {
    assert.equal(documentLetterheadError(defaultDocumentLetterhead('letter')), null);
    assert.equal(documentLetterheadError(defaultDocumentLetterhead('prescription')), null);
    assert.equal(documentPageSizeMm(defaultDocumentLetterhead('letter')).widthMm, 210);
    assert.equal(documentPageSizeMm(defaultDocumentLetterhead('prescription')).widthMm, 148);
    assert.match(
      documentLetterheadError({
        kind: 'letter',
        pageSize: 'a6',
        customWidthMm: null,
        customHeightMm: null,
      }) ?? '',
      /Formatgröße/,
    );
    assert.match(
      documentLetterheadError({
        kind: 'prescription',
        pageSize: 'custom',
        customWidthMm: 20,
        customHeightMm: 80,
      }) ?? '',
      /50 und 420/,
    );
    assert.equal(
      documentLetterheadError({
        kind: 'prescription',
        pageSize: 'custom',
        customWidthMm: 120,
        customHeightMm: 80,
      }),
      null,
    );
  });
});
