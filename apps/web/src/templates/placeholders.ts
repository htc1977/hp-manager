import { DOCUMENT_TEMPLATE_PLACEHOLDERS, DOCUMENT_TEMPLATE_PLACEHOLDER_LABELS } from '@hp/shared';
import type { InsertItem } from '../editor/MarkdownFallback';

/** Platzhalter im Menü des Vorlagenformulars. */
export const TEMPLATE_INSERTS: readonly InsertItem[] = DOCUMENT_TEMPLATE_PLACEHOLDERS.map(
  (value) => ({ value, label: DOCUMENT_TEMPLATE_PLACEHOLDER_LABELS[value] }),
);

/** Ohne Vorlage gibt es keinen Zusatztext, den `{{text}}` ersetzen könnte. */
export const PRESCRIPTION_INSERTS: readonly InsertItem[] = TEMPLATE_INSERTS.filter(
  (item) => item.value !== '{{text}}',
);

/** Im Zusatztext werden Platzhalter nicht ersetzt. */
export const NO_INSERTS: readonly InsertItem[] = [];
