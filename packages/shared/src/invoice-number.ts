/** Nummernkreis der Rechnung. Muster und Startnummer liegen in der Administration. */

export const DEFAULT_INVOICE_NUMBER_PATTERN = 'RE-{jahr}-{nummer}';
export const DEFAULT_INVOICE_NUMBER_START = 1;
export const INVOICE_NUMBER_MAX = 40;
export const INVOICE_NUMBER_START_MAX = 999_999;

const TOKEN = /\{(nummer|jahr|monat|tag)(?::([1-8]))?\}/g;
const LITERAL = /^[A-Za-z0-9._-]*$/;

export function invoiceNumberPatternError(pattern: string): string | null {
  const value = pattern.trim();
  if (value.length === 0 || value.length > INVOICE_NUMBER_MAX) {
    return 'Das Muster des Nummernkreises fehlt oder ist zu lang.';
  }
  if (!value.includes('{nummer}') && !/\{nummer:[1-8]\}/.test(value)) {
    return 'Das Muster braucht die Variable {nummer}.';
  }
  const stripped = value.replace(TOKEN, '');
  if (stripped.includes('{') || stripped.includes('}')) {
    return 'Das Muster enthält eine unbekannte Variable.';
  }
  if (!LITERAL.test(stripped)) {
    return 'Das Muster darf nur Buchstaben, Ziffern, Punkt, Unterstrich und Bindestrich enthalten.';
  }
  const sample = formatInvoiceNumber(value, '2026-12-25', 1);
  if (!sample) return 'Das Muster ergibt keine gültige Rechnungsnummer.';
  return null;
}

export function invoiceNumberStartError(start: number): string | null {
  if (!Number.isInteger(start) || start < 1 || start > INVOICE_NUMBER_START_MAX) {
    return `Die Startnummer liegt zwischen 1 und ${INVOICE_NUMBER_START_MAX}.`;
  }
  return null;
}

export function invoiceNumberUsesYear(pattern: string): boolean {
  return pattern.includes('{jahr}');
}

export function formatInvoiceNumber(
  pattern: string,
  issuedOn: string,
  sequence: number,
): string | null {
  if (!Number.isInteger(sequence) || sequence < 1) return null;
  const [year, month, day] = issuedOn.split('-');
  if (!year || !month || !day) return null;
  const formatted = pattern.trim().replace(TOKEN, (_all, name: string, width?: string) => {
    if (name === 'jahr') return year;
    if (name === 'monat') return month;
    if (name === 'tag') return day;
    const size = width ? Number(width) : 4;
    return String(sequence).padStart(size, '0');
  });
  if (formatted.length === 0 || formatted.length > INVOICE_NUMBER_MAX) return null;
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(formatted)) return null;
  return formatted;
}

export function invoiceNumberFileSafe(number: string): boolean {
  return (
    number.length > 0 &&
    number.length <= INVOICE_NUMBER_MAX &&
    /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(number)
  );
}
