import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_INVOICE_LAYOUT,
  DOCUMENT_TEMPLATE_KIND_KEYS,
  defaultDocumentLetterhead,
  usedFontFaceIds,
  type PracticeFontInfo,
} from '@hp/shared';
import {
  copyAllDescription,
  defaultPageChoice,
  followSheetHint,
  followTopWarning,
  formatMm,
  pageNumberHint,
  ignoredPagesHint,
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
