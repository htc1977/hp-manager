import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_INVOICE_LAYOUT,
  DOCUMENT_TEMPLATE_KIND_KEYS,
  INVOICE_PAGE_SIZES,
  defaultDocumentLetterhead,
  defaultLayoutFor,
  documentLetterheadError,
  documentMeasureRanges,
  documentPageSizeMm,
  layoutError,
  layoutRanges,
  usedFontFaceIds,
  type PracticeFontInfo,
} from '@hp/shared';
import {
  copyAllDescription,
  deleteSheetDescription,
  defaultPageChoice,
  followSheetHint,
  followTopWarning,
  formatMm,
  pageNumberHint,
  ignoredPagesHint,
  measureError,
  measureRangeText,
  measureSources,
  parseMm,
  replaceHint,
  sameDraft,
  sheetStatus,
  uploadLabel,
} from './letterhead-form';

const both = { letterheadFirst: 'pdf', letterheadFollow: 'svg' } as const;
const none = { letterheadFirst: null, letterheadFollow: null };

describe('Briefpapier-Formular', () => {
  it('liest Maße mit Komma und lehnt leere Eingaben ab', () => {
    assert.equal(formatMm(16.8), '16,8');
    assert.equal(parseMm('16,8'), 16.8);
    assert.ok(Number.isNaN(parseMm('')));
    assert.ok(Number.isNaN(parseMm('abc')));
    assert.equal(sameDraft({ a: '10,0' }, { a: '10' }, ['a']), true);
    assert.equal(sameDraft({ a: '' }, { a: '10' }, ['a']), false);
  });

  it('beschriftet Upload und Zustand passend zur Seite', () => {
    assert.equal(uploadLabel('first'), 'Briefpapier für die erste Seite hochladen');
    assert.equal(uploadLabel('follow'), 'Briefpapier für Folgeseiten hochladen');
    assert.equal(sheetStatus(both, 'first'), 'Hinterlegt');
    assert.equal(sheetStatus(none, 'follow'), 'Standard');
    assert.equal(sheetStatus({ ...none, letterheadFirst: 'pdf' }, 'follow'), 'Wie erste Seite');
  });

  it('wählt die Übernahme vor und weist auf Seiten und Ersetzen hin', () => {
    assert.equal(defaultPageChoice('first'), 'both');
    assert.equal(defaultPageChoice('follow'), 'first');
    assert.equal(ignoredPagesHint(2), null);
    assert.match(ignoredPagesHint(3) ?? '', /ignoriert/);
    assert.match(ignoredPagesHint(5) ?? '', /3 bis 5/);
    assert.equal(replaceHint(none, 'first', 'both'), null);
    assert.match(replaceHint(both, 'follow', 'first') ?? '', /der Folgeseiten wird/);
    assert.match(replaceHint(both, 'first', 'both') ?? '', /werden ersetzt/);
  });

  it('erklärt das Kopieren auf alle Arten', () => {
    const text = copyAllDescription('letter', both);
    assert.match(text, /von Brief auf Rechnung, Attest, Einverständnis und Rezept/);
    assert.match(text, /PDF-Datei/);
  });

  it('bietet nur Quellen gleichen Formats an', () => {
    const kinds = DOCUMENT_TEMPLATE_KIND_KEYS.map((kind) => ({
      ...defaultDocumentLetterhead(kind),
      ...none,
      letterheadFirstVersion: null,
      letterheadFollowVersion: null,
    }));
    const keys = (kind: 'letter' | 'prescription', widthMm: number, heightMm: number) =>
      measureSources(kind, { widthMm, heightMm }, kinds, DEFAULT_INVOICE_LAYOUT).map(
        (entry) => entry.key,
      );
    assert.deepEqual(keys('letter', 210, 297), ['invoice', 'certificate', 'consent']);
    assert.deepEqual(keys('prescription', 148, 210), []);
  });

  it('kennzeichnet nur tatsächlich genutzte Schnitte', () => {
    const face = (id: number, style: PracticeFontInfo['style'], weight: number) => ({
      id,
      label: `f${id}`,
      family: 'Lato',
      style,
      weight,
      inUse: true,
    });
    const fonts = [
      face(1, 'regular', 300),
      face(2, 'regular', 400),
      face(3, 'bold', 700),
      face(4, 'bold', 900),
    ];
    assert.deepEqual([...usedFontFaceIds(fonts, 2)], [2, 3]);
    assert.equal(usedFontFaceIds(fonts, null).size, 0);
  });
});

describe('Hinweise zu Folgeseiten und Seitenzahl', () => {
  const reused = { letterheadFirst: 'pdf', letterheadFollow: null } as const;
  const own = { letterheadFirst: 'pdf', letterheadFollow: 'pdf' } as const;
  const none = { letterheadFirst: null, letterheadFollow: null } as const;
  const measures = {
    contentTopFirstMm: 100,
    contentTopFollowMm: 36,
    bottomGapFirstMm: 20,
    bottomGapFollowMm: 25,
  };

  it('erklärt übernommenes Briefpapier nur an der Folgeseite', () => {
    assert.match(
      followSheetHint(reused, 'follow') ?? '',
      /Kopfbereich.*eigenes Briefpapier.*Inhaltsbeginn/,
    );
    assert.equal(followSheetHint(reused, 'first'), null);
    assert.equal(followSheetHint(own, 'follow'), null);
    assert.equal(followSheetHint(none, 'follow'), null);
  });

  it('warnt bei deutlich höherem Inhaltsbeginn der Folgeseiten', () => {
    assert.match(followTopWarning(reused, measures) ?? '', /36 mm.*100 mm/);
    assert.equal(followTopWarning(reused, { ...measures, contentTopFollowMm: 95 }), null);
    assert.equal(followTopWarning(own, measures), null);
    assert.equal(followTopWarning(none, measures), null);
  });

  it('nennt die möglichen Lagen der Seitenzahl', () => {
    assert.match(
      pageNumberHint(measures, 297, 4),
      /bis 32 mm.*ab 277 mm.*Briefpapiers.*nicht geprüft/,
    );
    assert.match(pageNumberHint(measures, 297, 4, true), /bis 32 mm.*ab 272 mm.*nicht geprüft/);
  });
});

describe('Spannen der Maße', () => {
  it('zeigt die Spanne mit Komma und rundet die Obergrenze ab', () => {
    assert.equal(measureRangeText({ min: 0, max: 171.9 }), '0 bis 171,9 mm');
    assert.equal(measureRangeText({ min: 8, max: 100 / 3 }), '8 bis 33,33 mm');
  });

  it('markiert Werte außerhalb der Spanne', () => {
    const range = { min: 0, max: 6 };
    assert.equal(measureError('1,2', range), null);
    assert.equal(measureError('6', range), null);
    assert.equal(measureError('6,5', range), 'Erlaubt sind 0 bis 6 mm.');
    assert.equal(measureError('', range), 'Bitte ein Maß eingeben.');
    assert.equal(measureError('abc', range), 'Bitte eine Zahl eingeben.');
  });

  it('stimmt mit der Prüfung des Rechnungslayouts überein', () => {
    for (const { key: size } of INVOICE_PAGE_SIZES) {
      const layout = defaultLayoutFor(size);
      for (const [key, range] of Object.entries(layoutRanges(size))) {
        const value = layout[key as keyof typeof layout] as number;
        assert.equal(measureError(formatMm(value), range), null, `${size} ${key}`);
        assert.match(layoutError({ ...layout, [key]: range.max + 1 }) ?? '', /außerhalb/);
        assert.match(layoutError({ ...layout, [key]: range.min - 1 }) ?? '', /außerhalb/);
      }
    }
  });

  it('stimmt mit der Prüfung der übrigen Dokumentarten überein', () => {
    for (const kind of DOCUMENT_TEMPLATE_KIND_KEYS) {
      const layout = defaultDocumentLetterhead(kind);
      const ranges = documentMeasureRanges(layout, documentPageSizeMm(layout));
      for (const key of ['contentTopFirstMm', 'marginLeftMm', 'marginRightMm'] as const) {
        const range = ranges[key];
        assert.equal(measureError(formatMm(layout[key]), range), null);
        assert.match(
          documentLetterheadError({ ...layout, [key]: range.max + 1 }) ?? '',
          /außerhalb/,
        );
      }
    }
  });
});

describe('Briefpapier löschen', () => {
  it('nennt Seite, Dokumentart und die Folge', () => {
    const both = { letterheadFirst: 'pdf', letterheadFollow: 'svg' } as const;
    const first = { letterheadFirst: 'pdf', letterheadFollow: null } as const;
    const follow = { letterheadFirst: null, letterheadFollow: 'svg' } as const;
    assert.equal(
      deleteSheetDescription('invoice', first, 'first'),
      'Das Briefpapier der ersten Seite für „Rechnung“ wird gelöscht und alle Seiten verwenden danach den gezeichneten Bogen aus den Praxisdaten.',
    );
    assert.match(deleteSheetDescription('letter', both, 'first'), /„Brief“.*die erste Seite/);
    assert.match(
      deleteSheetDescription('letter', both, 'follow'),
      /Folgeseiten.*Briefpapier der ersten Seite/,
    );
    assert.match(deleteSheetDescription('letter', follow, 'follow'), /gezeichneten Bogen/);
  });
});
