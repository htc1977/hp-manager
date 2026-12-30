/** Formate, die der Markdown-Editor anbieten kann. */
export const EDITOR_FORMATS = ['ueberschriften', 'listen', 'fett', 'kursiv', 'links'] as const;
export type EditorFormat = (typeof EDITOR_FORMATS)[number];

export const EDITOR_AREAS = ['sitzungen', 'therapieplaene', 'rechnungen', 'vorlagen'] as const;
export type EditorArea = (typeof EDITOR_AREAS)[number];

/** Gilt, wenn `config.yaml` für einen Bereich nichts festlegt. */
export const DEFAULT_EDITOR_FORMATS: readonly EditorFormat[] = EDITOR_FORMATS;

/** Rechnungspositionen bieten ohne Festlegung nur Listen, fett und kursiv. */
export const DEFAULT_INVOICE_EDITOR_FORMATS: readonly EditorFormat[] = ['listen', 'fett', 'kursiv'];

export function defaultEditorFormats(area: EditorArea): readonly EditorFormat[] {
  return area === 'rechnungen' ? DEFAULT_INVOICE_EDITOR_FORMATS : DEFAULT_EDITOR_FORMATS;
}

/** Erlaubte Formate je Bereich aus `/config/config.yaml`. */
export type EditorConfig = Record<EditorArea, EditorFormat[]>;
