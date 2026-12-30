/**
 * Hält den gespeicherten Text fest, solange der Editor inhaltlich nichts geändert hat.
 * Der Editor schreibt Markdown in eigener Schreibweise („-“ wird „*“). `normalized` ist der
 * Ausgangstext in dieser Schreibweise.
 */
export type EditorContent = {
  original: string;
  normalized: string;
  current: string;
};

export function openContent(original: string): EditorContent {
  return { original, normalized: original.trim(), current: original.trim() };
}

export function changeContent(
  state: EditorContent,
  markdown: string,
  initialNormalize: boolean,
): EditorContent {
  if (initialNormalize) return { ...state, normalized: markdown.trim(), current: markdown.trim() };
  return { ...state, current: markdown.trim() };
}

/** Text, der gespeichert wird. Ohne Änderung oder nach Rückgängig ist es der Ausgangstext. */
export function contentToSave(state: EditorContent): string {
  return state.current === state.normalized ? state.original : state.current;
}

/** Ob der Text die Grenze überschreitet. Ein übernommener Vorschlag zählt erst nach einer Änderung. */
export function isTooLong(content: string, maxLength: number, acceptedProposal?: string): boolean {
  const text = content.trim();
  return text.length > maxLength && text !== acceptedProposal;
}
