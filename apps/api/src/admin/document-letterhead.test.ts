import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_INVOICE_LAYOUT,
  DOCUMENT_TEMPLATE_KIND_KEYS,
  allowedDocumentPageSizes,
  convertLegacyDocumentLayout,
  copyDocumentMeasures,
  defaultLayoutFor,
  documentTypography,
  layoutError,
  defaultDocumentLayout,
  defaultDocumentLetterhead,
  defaultDocumentSpacing,
  documentDateRightEdgeMm,
  documentLetterheadError,
  documentPageSizeMm,
  resizeDocumentLayout,
  sameDocumentFormat,
  type DocumentLetterheadLayout,
} from '@hp/shared';

const a4 = { widthMm: 210, heightMm: 297 };

function custom(widthMm: number, heightMm: number): DocumentLetterheadLayout {
  return {
    kind: 'prescription',
    pageSize: 'custom',
    customWidthMm: widthMm,
    customHeightMm: heightMm,
    ...defaultDocumentLayout('prescription', { widthMm, heightMm }),
  };
}

describe('Briefpapier', () => {
  it('nimmt die Voreinstellung an und lehnt eine fremde Größe ab', () => {
    assert.equal(documentLetterheadError(defaultDocumentLetterhead('letter')), null);
    assert.equal(documentLetterheadError(defaultDocumentLetterhead('prescription')), null);
    assert.equal(documentPageSizeMm(defaultDocumentLetterhead('letter')).widthMm, 210);
    assert.equal(documentPageSizeMm(defaultDocumentLetterhead('prescription')).widthMm, 148);
    const letter = defaultDocumentLetterhead('letter');
    const spacing = defaultDocumentSpacing(a4);
    assert.equal(letter.contentTopFirstMm, spacing.contentTopFirstMm);
    assert.equal(letter.marginLeftMm, spacing.marginLeftMm);
    assert.match(documentLetterheadError({ ...letter, pageSize: 'a6' }) ?? '', /Formatgröße/);
    assert.match(
      documentLetterheadError({
        ...defaultDocumentLetterhead('prescription'),
        pageSize: 'custom',
        customWidthMm: 20,
        customHeightMm: 80,
      }) ?? '',
      /50 und 420/,
    );
    assert.equal(documentLetterheadError(custom(120, 80)), null);
    assert.match(
      documentLetterheadError({ ...letter, contentTopFirstMm: 280 }) ?? '',
      /Inhaltsbeginn|Platz/,
    );
  });

  it('hat gültige Voreinstellungen für jede Art und jedes Format', () => {
    for (const kind of DOCUMENT_TEMPLATE_KIND_KEYS) {
      for (const pageSize of allowedDocumentPageSizes(kind)) {
        if (pageSize === 'custom') continue;
        const layout = {
          kind,
          pageSize,
          customWidthMm: null,
          customHeightMm: null,
          ...defaultDocumentLayout(kind, documentPageSizeMm({ pageSize })),
        };
        assert.equal(documentLetterheadError(layout), null, `${kind} ${pageSize}`);
      }
    }
    for (const [w, h] of [
      [60, 60],
      [70, 200],
      [200, 70],
      [180, 250],
      [420, 420],
    ] as const) {
      assert.equal(documentLetterheadError(custom(w, h)), null, `${w}x${h}`);
    }
  });

  it('setzt die Bausteine je Art und folgt auf A4 der Rechnung', () => {
    for (const kind of ['letter', 'certificate'] as const) {
      const layout = defaultDocumentLetterhead(kind);
      assert.equal(layout.recipientBlock, 'address');
      assert.equal(layout.pageNumberMode, 'multiple');
    }
    assert.equal(defaultDocumentLetterhead('consent').recipientBlock, 'patient');
    assert.equal(defaultDocumentLetterhead('consent').pageNumberMode, 'multiple');
    assert.equal(defaultDocumentLetterhead('prescription').recipientBlock, 'patient');
    assert.equal(defaultDocumentLetterhead('prescription').pageNumberMode, 'off');
    for (const kind of DOCUMENT_TEMPLATE_KIND_KEYS) {
      assert.equal(defaultDocumentLetterhead(kind).dateEnabled, true);
      assert.equal(defaultDocumentLetterhead(kind).kindEnabled, false);
    }
    const letter = defaultDocumentLetterhead('letter');
    assert.deepEqual(
      [letter.addressXMm, letter.addressYMm, letter.addressWidthMm, letter.addressHeightMm],
      [24, 53, 85, 40],
    );
    assert.equal(documentDateRightEdgeMm(letter, a4), 200);
    assert.deepEqual([letter.dateYMm, letter.pageNumberXMm, letter.pageNumberYMm], [53, 155, 267]);
  });

  it('lehnt ungültige und überlappende Maße ab', () => {
    const letter = defaultDocumentLetterhead('letter');
    const error = (change: Partial<DocumentLetterheadLayout>) =>
      documentLetterheadError({ ...letter, ...change }) ?? '';
    assert.match(error({ addressXMm: -1 }), /Adressfeld: Abstand links/);
    assert.match(error({ addressWidthMm: Number.NaN }), /keine Zahl/);
    assert.match(error({ addressXMm: 140 }), /ragt über die Seite/);
    assert.match(error({ dateRightMm: 110 }), /Datum überdeckt das Adressfeld/);
    assert.match(error({ contentTopFirstMm: 80 }), /überdeckt das Adressfeld.*93 mm/);
    assert.match(error({ dateYMm: 99 }), /überdeckt das Datum/);
    assert.match(error({ recipientBlock: 'patient', patientYMm: 95 }), /den Patientenblock/);
    assert.match(error({ pageNumberYMm: 150 }), /Seitenzahl überdeckt den Inhalt der ersten/);
    assert.match(error({ pageNumberYMm: 55, pageNumberXMm: 120 }), /Inhalt der Folgeseiten/);
    assert.match(error({ pageNumberXMm: 30, pageNumberYMm: 60 }), /Seitenzahl überdeckt das/);
    assert.equal(error({ recipientBlock: 'none', dateEnabled: false, contentTopFirstMm: 40 }), '');
    assert.equal(error({ pageNumberMode: 'off', pageNumberYMm: 150 }), '');
  });

  it('erhält gespeicherte Abstände und rückt den Inhalt unter die Bausteine', () => {
    const stored = {
      contentTopFirstMm: 48,
      contentTopFollowMm: 40,
      bottomGapFirstMm: 22,
      bottomGapFollowMm: 20,
      marginLeftMm: 18,
      marginRightMm: 19,
    };
    assert.deepEqual(
      { ...stored, ...pick(convertLegacyDocumentLayout('letter', a4, stored), stored) },
      { ...stored, contentTopFirstMm: 100 },
    );
    const low = convertLegacyDocumentLayout('letter', a4, { ...stored, contentTopFirstMm: 120 });
    assert.equal(low.contentTopFirstMm, 120);
    const tight = convertLegacyDocumentLayout('letter', a4, { bottomGapFirstMm: 80 });
    assert.equal(
      documentLetterheadError({ ...defaultDocumentLetterhead('letter'), ...tight }),
      null,
    );
    const small = custom(100, 60);
    const converted = convertLegacyDocumentLayout(
      'prescription',
      { widthMm: 100, heightMm: 60 },
      { contentTopFirstMm: 8 },
    );
    assert.equal(documentLetterheadError({ ...small, ...converted }), null);
  });

  it('übernimmt gemeinsame Maße und behält die aktiven Bausteine', () => {
    const consent = defaultDocumentLetterhead('consent');
    const copied = copyDocumentMeasures(consent, {
      invoice: { ...DEFAULT_INVOICE_LAYOUT, addressXMm: 30, metaRightMm: 15 },
    });
    assert.equal(copied.recipientBlock, 'patient');
    assert.equal(copied.addressXMm, 30);
    assert.equal(copied.patientXMm, 30);
    assert.equal(copied.dateRightMm, 15);
    assert.equal(copied.marginLeftMm, consent.marginLeftMm);
    const other = copyDocumentMeasures(consent, {
      document: { ...defaultDocumentLetterhead('letter'), marginLeftMm: 25, kindEnabled: true },
    });
    assert.equal(other.marginLeftMm, 25);
    assert.equal(other.kindEnabled, false);
    assert.equal(other.kind, 'consent');
    assert.equal(sameDocumentFormat(a4, { widthMm: 148, heightMm: 210 }), false);
  });

  it('setzt Brief-Voreinstellungen unter Kontaktblock und über den Fußbereich', () => {
    const letter = defaultDocumentLayout('letter', a4);
    assert.equal(letter.contentTopFollowMm, 53);
    assert.ok(letter.bottomGapFirstMm >= 32);
    assert.ok(letter.bottomGapFollowMm >= 32);
    const certificate = defaultDocumentLayout('certificate', a4);
    assert.equal(certificate.contentTopFollowMm, 36);
  });

  it('setzt die Seitenzahl in einen eigenen Streifen unter dem Inhalt', () => {
    for (const kind of DOCUMENT_TEMPLATE_KIND_KEYS) {
      for (const pageSize of allowedDocumentPageSizes(kind)) {
        if (pageSize === 'custom') continue;
        const page = documentPageSizeMm({ pageSize });
        for (const reused of [false, true]) {
          const layout = defaultDocumentLayout(kind, page, undefined, reused);
          const end = page.heightMm - layout.bottomGapFirstMm;
          assert.ok(layout.pageNumberYMm >= end + 1, `${kind} ${pageSize}`);
          const below =
            page.heightMm - layout.pageNumberYMm - documentTypography(page).pageNumberLineMm;
          assert.ok(below >= layout.marginLeftMm, `${kind} ${pageSize}: Fußbereich`);
          assert.equal(layout.contentTopFollowMm === layout.contentTopFirstMm, reused);
          const full = { kind, pageSize, customWidthMm: null, customHeightMm: null, ...layout };
          assert.equal(documentLetterheadError({ ...full, pageNumberMode: 'always' }), null);
        }
      }
    }
    for (const pageSize of ['a4', 'a5', 'letter'] as const) {
      const invoice = defaultLayoutFor(pageSize, true);
      assert.equal(layoutError(invoice), null);
      assert.equal(invoice.contentTopFollowMm, invoice.contentTopFirstMm);
      assert.ok(defaultLayoutFor(pageSize).contentTopFollowMm < invoice.contentTopFirstMm);
      const copied = copyDocumentMeasures(
        { ...defaultDocumentLetterhead('letter'), pageSize },
        { invoice },
      );
      assert.equal(documentLetterheadError(copied), null, pageSize);
    }
  });

  it('behält beim Formatwechsel die Voreinstellung für übernommenes Briefpapier', () => {
    const next = resizeDocumentLayout(
      defaultDocumentLetterhead('letter', true),
      { pageSize: 'a5', customWidthMm: null, customHeightMm: null },
      true,
    );
    assert.equal(next.contentTopFollowMm, 76);
  });

  it('setzt beim Formatwechsel passende Voreinstellungen ein', () => {
    const letter = { ...defaultDocumentLetterhead('letter'), kindEnabled: true };
    const next = resizeDocumentLayout(letter, {
      pageSize: 'a5',
      customWidthMm: null,
      customHeightMm: null,
    });
    assert.equal(documentLetterheadError(next), null);
    assert.equal(next.kindEnabled, true);
    const rx = resizeDocumentLayout(defaultDocumentLetterhead('prescription'), {
      pageSize: 'a6',
      customWidthMm: null,
      customHeightMm: null,
    });
    assert.equal(
      rx.patientYMm,
      defaultDocumentLayout('prescription', { widthMm: 105, heightMm: 148 }).patientYMm,
    );
  });
});

function pick(source: Record<string, unknown>, like: Record<string, number>) {
  return Object.fromEntries(Object.keys(like).map((key) => [key, source[key]]));
}
