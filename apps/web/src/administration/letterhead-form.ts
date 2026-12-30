import {
  DOCUMENT_TEMPLATE_KINDS,
  defaultHeadTopMm,
  documentPageSizeMm,
  documentTemplateKindLabel,
  pageSizeMm,
  reusesFirstLetterhead,
  type DocumentLetterheadKindView,
  type DocumentTemplateKind,
  type InvoiceLayout,
  type LetterheadKind,
  type LetterheadPageChoice,
  type MeasureRange,
  sameDocumentFormat,
} from '@hp/shared';
import type { ConfirmDetail } from '../components/confirm-dialog';

export type Sheet = 'first' | 'follow';
export type KindTab = DocumentTemplateKind | 'invoice';

export const KIND_TABS: Array<{ key: KindTab; label: string }> = [
  { key: 'invoice', label: 'Rechnung' },
  ...DOCUMENT_TEMPLATE_KINDS,
];

export function parseKindTab(value: string | null): KindTab {
  return KIND_TABS.find((entry) => entry.key === value)?.key ?? 'invoice';
}

export function kindTabLabel(kind: KindTab): string {
  return kind === 'invoice' ? 'Rechnung' : documentTemplateKindLabel(kind);
}

export function formatMm(value: number | null): string {
  if (value == null) return '';
  return String(Math.round(value * 100) / 100).replace('.', ',');
}

/** Leere oder unlesbare Eingaben ergeben NaN. */
export function parseMm(value: string): number {
  const text = value.trim().replace(',', '.');
  return /^-?(\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : Number.NaN;
}

/** Zulässige Spanne. Eine krumme Obergrenze wird abgerundet, damit der gezeigte Wert gilt. */
export function measureRangeText({ min, max }: MeasureRange): string {
  const upper = Math.floor(max * 100 + 1e-6) / 100;
  return `${formatMm(min)} bis ${formatMm(upper)} mm`;
}

/** Meldung zu einem Maß außerhalb seiner Spanne, geprüft wie in der API. */
export function measureError(value: string, { min, max }: MeasureRange): string | null {
  if (!value.trim()) return 'Bitte ein Maß eingeben.';
  const parsed = parseMm(value);
  if (!Number.isFinite(parsed)) return 'Bitte eine Zahl eingeben.';
  const rounded = Math.round(parsed * 100) / 100;
  return rounded < min || rounded > max ? `Erlaubt sind ${measureRangeText({ min, max })}.` : null;
}

export function toDraft<K extends string>(
  source: Record<K, number>,
  keys: readonly K[],
): Record<K, string> {
  return Object.fromEntries(keys.map((key) => [key, formatMm(source[key])])) as Record<K, string>;
}

export function fromDraft<K extends string>(
  draft: Record<K, string>,
  keys: readonly K[],
): Record<K, number> {
  return Object.fromEntries(keys.map((key) => [key, parseMm(draft[key])])) as Record<K, number>;
}

export function sameDraft<K extends string>(
  left: Record<K, string>,
  right: Record<K, string>,
  keys: readonly K[],
): boolean {
  return keys.every(
    (key) => left[key] === right[key] || parseMm(left[key]) === parseMm(right[key]),
  );
}

export type StoredSheets = {
  letterheadFirst: LetterheadKind | null;
  letterheadFollow: LetterheadKind | null;
};

export function sheetStatus(stored: StoredSheets, sheet: Sheet): string {
  if (sheet === 'first') return stored.letterheadFirst ? 'Hinterlegt' : 'Standard';
  if (stored.letterheadFollow) return 'Hinterlegt';
  return stored.letterheadFirst ? 'Wie erste Seite' : 'Standard';
}

export function uploadLabel(sheet: Sheet): string {
  return sheet === 'first'
    ? 'Briefpapier für die erste Seite hochladen'
    : 'Briefpapier für Folgeseiten hochladen';
}

export function defaultPageChoice(sheet: Sheet): LetterheadPageChoice {
  return sheet === 'first' ? 'both' : 'first';
}

export function ignoredPagesHint(pages: number): string | null {
  if (pages <= 2) return null;
  return pages === 3
    ? 'Das PDF hat 3 Seiten. Alle weiteren Seiten (Seite 3) werden ignoriert.'
    : `Das PDF hat ${pages} Seiten. Alle weiteren Seiten (Seite 3 bis ${pages}) werden ignoriert.`;
}

export function replaceHint(
  stored: StoredSheets,
  sheet: Sheet,
  choice: LetterheadPageChoice,
): string | null {
  const first = stored.letterheadFirst !== null && (choice === 'both' || sheet === 'first');
  const follow = stored.letterheadFollow !== null && (choice === 'both' || sheet === 'follow');
  if (first && follow) {
    return 'Die vorhandenen Briefpapiere der ersten Seite und der Folgeseiten werden ersetzt.';
  }
  if (first) return 'Das vorhandene Briefpapier der ersten Seite wird ersetzt.';
  if (follow) return 'Das vorhandene Briefpapier der Folgeseiten wird ersetzt.';
  return null;
}

export function deleteSheetDescription(kind: KindTab, stored: StoredSheets, sheet: Sheet): string {
  const page = sheet === 'first' ? 'der ersten Seite' : 'der Folgeseiten';
  const after =
    sheet === 'follow' && stored.letterheadFirst
      ? 'die Folgeseiten verwenden danach das Briefpapier der ersten Seite'
      : sheet === 'first' && !stored.letterheadFollow
        ? 'alle Seiten verwenden danach den gezeichneten Bogen aus den Praxisdaten'
        : sheet === 'first'
          ? 'die erste Seite verwendet danach den gezeichneten Bogen aus den Praxisdaten'
          : 'die Folgeseiten verwenden danach den gezeichneten Bogen aus den Praxisdaten';
  return `Das Briefpapier ${page} für „${kindTabLabel(kind)}“ wird gelöscht und ${after}.`;
}

export function copyAllDescription(kind: KindTab, stored: StoredSheets): string {
  const targets = KIND_TABS.filter((entry) => entry.key !== kind).map((entry) => entry.label);
  const list = `${targets.slice(0, -1).join(', ')} und ${targets[targets.length - 1]}`;
  const state = (file: LetterheadKind | null) =>
    file ? `die hinterlegte ${file.toUpperCase()}-Datei` : 'kein Briefpapier';
  return (
    `Kopiert wird nur das Briefpapier von ${kindTabLabel(kind)} auf ${list}. ` +
    `Erste Seite: ${state(stored.letterheadFirst)}. Folgeseiten: ${state(stored.letterheadFollow)}. ` +
    'Vorhandene Briefpapiere dieser Arten werden ersetzt oder entfernt. Format und Maße bleiben unverändert.'
  );
}

export type MeasureSource = {
  key: KindTab;
  label: string;
  source: { invoice: InvoiceLayout } | { document: DocumentLetterheadKindView };
};

export function measureSources(
  kind: DocumentTemplateKind,
  page: { widthMm: number; heightMm: number },
  kinds: DocumentLetterheadKindView[],
  invoice: InvoiceLayout,
): MeasureSource[] {
  const sources: MeasureSource[] = [];
  if (sameDocumentFormat(page, pageSizeMm(invoice.pageSize))) {
    sources.push({ key: 'invoice', label: 'Rechnung', source: { invoice } });
  }
  for (const entry of kinds) {
    if (entry.kind !== kind && sameDocumentFormat(page, documentPageSizeMm(entry))) {
      sources.push({
        key: entry.kind,
        label: kindTabLabel(entry.kind),
        source: { document: entry },
      });
    }
  }
  return sources;
}

type ContentMeasures = {
  contentTopFirstMm: number;
  contentTopFollowMm: number;
  bottomGapFirstMm: number;
  bottomGapFollowMm: number;
};

export function followSheetHint(stored: StoredSheets, sheet: Sheet): string | null {
  if (
    sheet !== 'follow' ||
    !reusesFirstLetterhead(stored.letterheadFirst, stored.letterheadFollow)
  ) {
    return null;
  }
  return (
    'Für Folgeseiten ist kein eigenes Briefpapier hinterlegt. Deshalb wird das Briefpapier der ersten Seite auch auf den Folgeseiten verwendet, einschließlich seines Kopfbereichs. ' +
    'Damit der Text nicht darüber läuft, laden Sie ein eigenes Briefpapier für Folgeseiten hoch oder setzen Sie den Inhaltsbeginn der Folgeseiten unter den Kopfbereich.'
  );
}

/** Warnt, wenn der Inhalt der Folgeseiten oberhalb des festen Schwellwerts des Formats beginnt. */
export function followTopWarning(
  stored: StoredSheets,
  { contentTopFollowMm }: { contentTopFollowMm: number },
  page: { widthMm: number; heightMm: number },
): string | null {
  if (!reusesFirstLetterhead(stored.letterheadFirst, stored.letterheadFollow)) return null;
  const threshold = defaultHeadTopMm(page);
  if (!(Math.round(contentTopFollowMm * 100) / 100 < threshold)) return null;
  return `Der Inhalt der Folgeseiten beginnt bei ${formatMm(contentTopFollowMm)} mm und damit oberhalb von ${formatMm(threshold)} mm, wo auf diesem Format üblicherweise die Kopfbausteine beginnen. Er kann im Kopfbereich des übernommenen Briefpapiers liegen.`;
}

/** Maße, die das Zurücksetzen ändert, mit bisherigem und neuem Wert. */
export function resetChanges<K extends string>(
  fields: ReadonlyArray<readonly [K, string]>,
  draft: Record<K, string>,
  defaults: Record<K, number>,
): ConfirmDetail[] {
  return fields.flatMap(([key, label]) => {
    const after = formatMm(defaults[key]);
    if (parseMm(draft[key]) === parseMm(after)) return [];
    const entered = parseMm(draft[key]);
    const before = Number.isFinite(entered)
      ? `${formatMm(entered)} mm`
      : draft[key].trim() || 'leer';
    return [{ label, before, after: `${after} mm` }];
  });
}

export function resetDescription(kind: KindTab, format: string): string {
  const kept =
    kind === 'invoice'
      ? 'Briefpapier und Format bleiben unverändert.'
      : 'Briefpapier, Format und die Auswahl der Bausteine bleiben unverändert.';
  return `Diese Maße für „${kindTabLabel(kind)}“ (${format}) werden im Formular auf die Voreinstellungen gesetzt. Gespeichert wird erst mit „Speichern“. ${kept} Bereits erzeugte PDFs ändern sich nicht.`;
}

export function pageNumberHint(
  measures: ContentMeasures,
  heightMm: number,
  lineMm: number,
  invoice = false,
): string {
  const top = invoice
    ? measures.contentTopFollowMm
    : Math.min(measures.contentTopFirstMm, measures.contentTopFollowMm);
  const bottom =
    heightMm -
    (invoice
      ? measures.bottomGapFollowMm
      : Math.min(measures.bottomGapFirstMm, measures.bottomGapFollowMm));
  const unchecked =
    'Ob die Seitenzahl Grafiken oder Text des Briefpapiers überdeckt, wird nicht geprüft.';
  if (invoice) {
    return `Abstand oben: Die Seitenzahl sollte über dem Inhalt der Folgeseiten (bis ${formatMm(Math.max(0, top - lineMm))} mm) oder darunter (ab ${formatMm(bottom)} mm) liegen. Eine Überdeckung des Inhalts sowie von Grafiken oder Text des Briefpapiers wird nicht geprüft.`;
  }
  return `Abstand oben: Die Seitenzahl darf über dem Inhalt (bis ${formatMm(Math.max(0, top - lineMm))} mm) oder unter dem Inhalt (ab ${formatMm(bottom)} mm) liegen. Für mehr Platz darunter den Abstand zum Seitenende vergrößern. ${unchecked}`;
}
