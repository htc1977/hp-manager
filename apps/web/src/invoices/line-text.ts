import { INVOICE_LINE_TEXT_MAX, displayHoursDe, hoursQuantity } from '@hp/shared';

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

type LineContent = {
  text: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  vat: boolean;
  sessionNoteId: number | null;
};

/** Eine neue Position ohne Eingaben. Nur sie verschwindet ohne Rückfrage. */
export function isUntouchedLine(line: LineContent): boolean {
  return (
    line.sessionNoteId === null &&
    line.text.trim() === '' &&
    line.unitPrice.trim() === '' &&
    line.quantity.trim() === '1' &&
    line.unit.trim() === 'Stück' &&
    !line.vat
  );
}

export function removeLineDescription(line: LineContent, number: number): string {
  const words = line.text.replace(/\s+/g, ' ').trim();
  const excerpt = words.length > 60 ? `${words.slice(0, 60).trimEnd()} …` : words;
  const subject = `Position ${number}${excerpt ? ` „${excerpt}“` : ''}`;
  return line.sessionNoteId === null
    ? `${subject} wird mit allen Eingaben aus diesem Rechnungsentwurf entfernt.`
    : `${subject} wird aus diesem Rechnungsentwurf entfernt. Die Sitzung bleibt abrechenbar.`;
}

export function priceUnit(mode: 'flat' | 'time' | null): string {
  return mode === 'time' ? '€/Std.' : '€';
}

export function roundingHint(minutes: number): string {
  return `${minutes} Min. ergeben ${displayHoursDe(hoursQuantity(minutes))} Std. Die Stunden werden kaufmännisch auf zwei Nachkommastellen gerundet.`;
}
