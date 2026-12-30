import { INVOICE_LINE_TEXT_MAX } from '@hp/shared';

type LineText = { text: string; proposal?: string };

/** Meldung zum Positionstext. Der unveränderte Vorschlag aus einer Sitzung gilt immer. */
export function lineTextError(lines: readonly LineText[]): string | null {
  for (const [index, line] of lines.entries()) {
    const text = line.text.trim();
    if (text.length === 0) return `Position ${index + 1}: Der Text fehlt.`;
    if (text.length > INVOICE_LINE_TEXT_MAX && text !== line.proposal) {
      return `Position ${index + 1}: Der Text ist zu lang (höchstens ${INVOICE_LINE_TEXT_MAX} Zeichen).`;
    }
  }
  return null;
}
