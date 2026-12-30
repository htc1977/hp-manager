import {
  DEFAULT_INVOICE_EDITOR_FORMATS,
  INVOICE_LINE_TEXT_MAX,
  displayHours,
  hoursQuantity,
  timeLineNetCents,
  type EditorFormat,
} from '@hp/shared';
import { markdownToPlainText, restrictMarkdown } from '../markdown/markdown';
import { formatDateOnly, parseDateOnly } from '../patients/patient-rules';
import { stripMarkdown } from '../sessions/session-rules';

export const LINE_TEXT_MAX = INVOICE_LINE_TEXT_MAX;
export const LINE_COUNT_MAX = 40;
export const VAT_PERCENT = 19;

const QUANTITY = /^(\d{1,7})(?:\.(\d{1,6}))?$/;
const MONEY = /^(\d{1,7})(?:\.(\d{1,2}))?$/;

export type BillingMode = 'flat' | 'time';

export type VatMode = {
  smallBusiness: boolean;
  allowPositionVat: boolean;
};

export type DraftLine = {
  text: string;
  /** True, wenn der Text der unveränderte Vorschlag aus der Sitzung ist. */
  unchangedProposal?: boolean;
  quantity: string;
  unit: string;
  unitPrice: string;
  vat: boolean;
  sessionNoteId: number | null;
  billingMode?: BillingMode | null;
  durationMinutes?: number | null;
};

export type PricedLine = {
  text: string;
  /** Ohne Kennzeichen ist der Text reiner Text wie in früher ausgestellten Rechnungen. */
  textMarkdown?: boolean;
  quantity: string;
  unit: string;
  unitPrice: string;
  vat: boolean;
  lineNet: string;
  sessionNoteId: number | null;
  billingMode: BillingMode | null;
  durationMinutes: number | null;
};

export type PricedInvoice = {
  lines: PricedLine[];
  exemptNet: string;
  taxableNet: string;
  vatAmount: string;
  grossAmount: string;
  taxNote: string;
};

/** Bezug einer Stornorechnung auf ihr Original. */
export type InvoiceCancellation = {
  originalNumber: string;
  originalIssuedOn: string;
  reason: string | null;
};

export function cancellationNote(input: InvoiceCancellation): string {
  return `Storno zu Rechnung ${input.originalNumber} vom ${germanDate(input.originalIssuedOn)}`;
}

/** Kehrt das Vorzeichen eines gespeicherten Betrags um. Null bleibt ohne Vorzeichen. */
export function negateAmount(value: string): string {
  return formatCents(-signedCents(value));
}

/** Liest einen gespeicherten Betrag mit Vorzeichen in Cent. */
export function signedCents(value: string): bigint {
  const negative = value.startsWith('-');
  const [whole, fraction = '00'] = (negative ? value.slice(1) : value).split('.');
  const cents = BigInt(whole || '0') * 100n + BigInt(fraction.padEnd(2, '0').slice(0, 2));
  return negative ? -cents : cents;
}

/** Dieselben Positionen mit negativen Beträgen und Summen. Die Menge bleibt. */
export function negateInvoice(invoice: PricedInvoice): PricedInvoice {
  return {
    ...invoice,
    lines: invoice.lines.map((line) => ({
      ...line,
      unitPrice: negateAmount(line.unitPrice),
      lineNet: negateAmount(line.lineNet),
    })),
    exemptNet: negateAmount(invoice.exemptNet),
    taxableNet: negateAmount(invoice.taxableNet),
    vatAmount: negateAmount(invoice.vatAmount),
    grossAmount: negateAmount(invoice.grossAmount),
  };
}

export function germanDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  if (!year || !month || !day) return iso;
  return `${day}.${month}.${year}`;
}

export function addCalendarDays(iso: string, days: number): string {
  const date = parseDateOnly(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return formatDateOnly(date);
}

export function invoiceNumber(year: number, sequence: number): string {
  return `RE-${year}-${String(sequence).padStart(4, '0')}`;
}

/** Positionstext für reine Textausgaben. */
export function plainLineText(line: Pick<PricedLine, 'text' | 'textMarkdown'>): string {
  return line.textMarkdown ? markdownToPlainText(line.text) : line.text;
}

/** Vorschlag für die übernommene Position als Markdown. Der Inhalt wird nie gekürzt. */
export function sessionPositionText(
  input: { date: string; durationMinutes: number; content: string },
  formats: readonly EditorFormat[] = DEFAULT_INVOICE_EDITOR_FORMATS,
): string {
  const body = restrictMarkdown(input.content, formats);
  const head = `Behandlung am ${germanDate(input.date)} (${input.durationMinutes} Min.)`;
  return body.length > 0 ? `${head}\n\n${body}` : head;
}

export { displayHours, hoursQuantity };

export function sessionLineDraft(
  mode: BillingMode,
  durationMinutes: number,
): { quantity: string; unit: string; billingMode: BillingMode; durationMinutes: number } {
  if (mode === 'time') {
    return {
      quantity: hoursQuantity(durationMinutes),
      unit: 'Std.',
      billingMode: 'time',
      durationMinutes,
    };
  }
  return {
    quantity: '1',
    unit: 'Sitzung',
    billingMode: 'flat',
    durationMinutes,
  };
}

export function formatQuantity(value: string): string {
  const [whole, fraction = ''] = value.split('.');
  const trimmed = fraction.replace(/0+$/, '');
  return trimmed.length === 0 ? (whole ?? '0') : `${whole}.${trimmed}`;
}

export function formatCents(cents: bigint): string {
  const sign = cents < 0n ? '-' : '';
  const absolute = cents < 0n ? -cents : cents;
  const whole = absolute / 100n;
  const fraction = (absolute % 100n).toString().padStart(2, '0');
  return `${sign}${whole}.${fraction}`;
}

export function formatEuro(cents: bigint): string {
  const [whole, fraction] = formatCents(cents).split('.');
  const grouped = (whole ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${grouped},${fraction} €`;
}

/** Teilt und rundet halbe Einheiten weg von null. */
export function divRoundHalfAway(numerator: bigint, denominator: bigint): bigint {
  const negative = numerator < 0n;
  const absolute = negative ? -numerator : numerator;
  const quotient = absolute / denominator;
  const remainder = absolute % denominator;
  const rounded = remainder * 2n >= denominator ? quotient + 1n : quotient;
  return negative ? -rounded : rounded;
}

export function priceInvoice(lines: DraftLine[], mode: VatMode): PricedInvoice | string {
  if (lines.length === 0) return 'Die Rechnung braucht mindestens eine Position.';
  if (lines.length > LINE_COUNT_MAX) return `Höchstens ${LINE_COUNT_MAX} Positionen.`;
  const seen = new Set<number>();
  const priced: PricedLine[] = [];
  for (const [index, line] of lines.entries()) {
    const label = `Position ${index + 1}`;
    const text = line.text.replace(/\r\n?/g, '\n').trim();
    if (
      text.length === 0 ||
      (text.length > LINE_TEXT_MAX && !line.unchangedProposal) ||
      markdownToPlainText(text).length === 0
    ) {
      return `${label}: der Text fehlt oder ist zu lang.`;
    }
    const billingMode =
      line.billingMode === 'flat' || line.billingMode === 'time' ? line.billingMode : null;
    const durationMinutes =
      typeof line.durationMinutes === 'number' && Number.isInteger(line.durationMinutes)
        ? line.durationMinutes
        : null;
    const quantityText =
      billingMode === 'time' && durationMinutes !== null && durationMinutes > 0
        ? hoursQuantity(durationMinutes)
        : line.quantity;
    const quantity = parseQuantity(quantityText);
    if (quantity === null) return `${label}: die Menge ist ungültig.`;
    const unit = line.unit.trim();
    if (unit.length === 0 || unit.length > 20)
      return `${label}: die Einheit fehlt oder ist zu lang.`;
    const unitPrice = parseMoney(line.unitPrice);
    if (unitPrice === null) return `${label}: der Einzelpreis ist ungültig.`;
    if (line.vat && (mode.smallBusiness || !mode.allowPositionVat)) {
      return mode.smallBusiness
        ? `${label}: im Kleingewerbe weist keine Position MwSt. aus.`
        : `${label}: MwSt. auf Positionen ist in den Einstellungen aus.`;
    }
    if (line.sessionNoteId !== null) {
      if (!Number.isInteger(line.sessionNoteId) || line.sessionNoteId < 1) {
        return `${label}: die Sitzung ist ungültig.`;
      }
      if (seen.has(line.sessionNoteId)) {
        return 'Eine Sitzung darf nur eine Position ergeben.';
      }
      seen.add(line.sessionNoteId);
    }
    const lineNet =
      billingMode === 'time' && durationMinutes !== null && durationMinutes > 0
        ? timeLineNetCents(durationMinutes, unitPrice.cents)
        : divRoundHalfAway(quantity.micro * unitPrice.cents, 1_000_000n);
    priced.push({
      text,
      textMarkdown: true,
      quantity: formatQuantity(quantity.canonical),
      unit,
      unitPrice: formatCents(unitPrice.cents),
      vat: line.vat,
      lineNet: formatCents(lineNet),
      sessionNoteId: line.sessionNoteId,
      billingMode,
      durationMinutes,
    });
  }
  let exempt = 0n;
  let taxable = 0n;
  for (const line of priced) {
    const net = parseMoney(line.lineNet);
    if (net === null) return 'Die Summe ist ungültig.';
    if (line.vat) taxable += net.cents;
    else exempt += net.cents;
  }
  const vat = divRoundHalfAway(taxable * BigInt(VAT_PERCENT), 100n);
  const gross = exempt + taxable + vat;
  return {
    lines: priced,
    exemptNet: formatCents(exempt),
    taxableNet: formatCents(taxable),
    vatAmount: formatCents(vat),
    grossAmount: formatCents(gross),
    taxNote: taxNote(mode.smallBusiness, exempt > 0n, taxable > 0n),
  };
}

export function taxNote(smallBusiness: boolean, exempt: boolean, taxable: boolean): string {
  if (smallBusiness) return 'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.';
  const parts: string[] = [];
  if (exempt) {
    parts.push('Heilbehandlungen sind gemäß § 4 Nr. 14 Buchst. a UStG umsatzsteuerfrei.');
  }
  if (taxable) parts.push('Positionen mit Umsatzsteuer unterliegen dem Regelsteuersatz von 19 %.');
  return parts.join(' ');
}

export function practiceError(input: {
  name: string;
  street: string;
  postalCode: string;
  city: string;
}): string | null {
  if (input.name.trim().length === 0 || input.name.trim().length > 200) {
    return 'Der Name der Praxis fehlt oder ist zu lang.';
  }
  if (input.street.trim().length === 0 || input.street.trim().length > 200) {
    return 'Die Straße der Praxis fehlt.';
  }
  if (!/^\d{4,5}$/.test(input.postalCode.trim())) return 'Die PLZ der Praxis ist ungültig.';
  if (input.city.trim().length === 0 || input.city.trim().length > 120) {
    return 'Der Ort der Praxis fehlt.';
  }
  return null;
}

export function ibanError(value: string): string | null {
  const compact = value.replace(/\s+/g, '').toUpperCase();
  if (compact.length === 0) return null;
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(compact) || !ibanChecksum(compact)) {
    return 'Die IBAN ist ungültig.';
  }
  return null;
}

export function bicError(value: string): string | null {
  const compact = value.replace(/\s+/g, '').toUpperCase();
  if (compact.length === 0) return null;
  if (!/^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(compact)) {
    return 'Der BIC ist ungültig.';
  }
  return null;
}

/**
 * GiroCode nach EPC069-12. Ohne Bankdaten oder ohne positiven Betrag entsteht keiner.
 */
export function giroCodeText(input: {
  bic: string;
  accountHolder: string;
  iban: string;
  grossAmount: string;
  reference: string;
}): string | null {
  const bic = input.bic.replace(/\s+/g, '').toUpperCase();
  const iban = input.iban.replace(/\s+/g, '').toUpperCase();
  const name = oneLine(input.accountHolder).slice(0, 70);
  const reference = oneLine(input.reference).slice(0, 140);
  const money = parseMoney(input.grossAmount);
  if (!bic || !iban || !name || !reference || money === null || money.cents <= 0n) return null;
  if (ibanError(iban) || bicError(bic)) return null;
  return [
    'BCD',
    '002',
    '1',
    'SCT',
    bic,
    name,
    iban,
    `EUR${formatCents(money.cents)}`,
    '',
    '',
    reference,
    '',
  ].join('\n');
}

function oneLine(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function ibanChecksum(iban: string): boolean {
  const rearranged = `${iban.slice(4)}${iban.slice(0, 4)}`;
  let rest = 0;
  for (const char of rearranged) {
    const digits = char >= 'A' && char <= 'Z' ? String(char.charCodeAt(0) - 55) : char;
    for (const digit of digits) rest = (rest * 10 + Number(digit)) % 97;
  }
  return rest === 1;
}

/** Komma oder Punkt als Dezimaltrennzeichen. Tausenderpunkte nur zusammen mit Komma. */
export function normalizeDecimal(value: string): string {
  const compact = value.trim().replace(/\s+/g, '');
  if (compact.includes(',') && compact.includes('.')) {
    if (!/^\d{1,3}(\.\d{3})+,\d{1,3}$/.test(compact)) return compact;
    return compact.replace(/\./g, '').replace(',', '.');
  }
  return compact.replace(',', '.');
}

function parseQuantity(value: string): { micro: bigint; canonical: string } | null {
  const match = QUANTITY.exec(normalizeDecimal(value));
  if (!match) return null;
  const whole = match[1] ?? '0';
  const fraction = (match[2] ?? '').padEnd(6, '0');
  const micro = BigInt(whole) * 1_000_000n + BigInt(fraction);
  if (micro <= 0n) return null;
  return { micro, canonical: `${whole}.${fraction}` };
}

function parseMoney(value: string): { cents: bigint } | null {
  const match = MONEY.exec(normalizeDecimal(value));
  if (!match) return null;
  const whole = match[1] ?? '0';
  const fraction = (match[2] ?? '').padEnd(2, '0');
  return { cents: BigInt(whole) * 100n + BigInt(fraction) };
}

/**
 * Letzter Versand einer Rechnung aus ihren AuditEvents, neueste zuerst.
 * Ausstellungen ohne Angabe `sent` stammen aus der Zeit, in der immer versendet wurde.
 */
export function lastSentAt(events: readonly { at: Date; after: unknown }[]): Date | null {
  for (const event of events) {
    if (!event.after || typeof event.after !== 'object') continue;
    const after = event.after as Record<string, unknown>;
    if (after.resent === true || after.sent === true) return event.at;
    if (typeof after.number === 'string' && after.sent === undefined && !after.cancelsNumber) {
      return event.at;
    }
  }
  return null;
}

const BILLABLE_EXCERPT_LENGTH = 80;

/** Einzeiliger Auszug für die Sitzungsauswahl. */
export function billableExcerpt(content: string): string {
  const chars = Array.from(stripMarkdown(content, '· ').replace(/\s+/g, ' ').trim());
  if (chars.length <= BILLABLE_EXCERPT_LENGTH) return chars.join('');
  return `${chars
    .slice(0, BILLABLE_EXCERPT_LENGTH - 1)
    .join('')
    .trimEnd()}…`;
}
