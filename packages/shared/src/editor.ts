/** Formate, die der Markdown-Editor anbieten kann. */
export const EDITOR_FORMATS = ['ueberschriften', 'listen', 'fett', 'kursiv', 'links'] as const;
export type EditorFormat = (typeof EDITOR_FORMATS)[number];

export const EDITOR_AREAS = ['sitzungen', 'therapieplaene'] as const;
export type EditorArea = (typeof EDITOR_AREAS)[number];

/** Gilt, wenn `config.yaml` für einen Bereich nichts festlegt. */
export const DEFAULT_EDITOR_FORMATS: readonly EditorFormat[] = EDITOR_FORMATS;

/** Erlaubte Formate je Bereich aus `/config/config.yaml`. */
export type EditorConfig = Record<EditorArea, EditorFormat[]>;
