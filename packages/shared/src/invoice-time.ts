/** Teilt und rundet halbe Einheiten weg von null. */
export function divRoundHalfAway(numerator: bigint, denominator: bigint): bigint {
  const negative = numerator < 0n;
  const absolute = negative ? -numerator : numerator;
  const quotient = absolute / denominator;
  const remainder = absolute % denominator;
  const rounded = remainder * 2n >= denominator ? quotient + 1n : quotient;
  return negative ? -rounded : rounded;
}

/** Stundenmenge aus Minuten, kaufmännisch auf zwei Nachkommastellen. */
export function hoursQuantity(minutes: number): string {
  const hundredths = divRoundHalfAway(BigInt(minutes) * 100n, 60n);
  const whole = hundredths / 100n;
  const fraction = (hundredths % 100n).toString().padStart(2, '0');
  return formatHourQuantity(`${whole}.${fraction}`);
}

export function displayHours(quantity: string): string {
  const parsed = Number(quantity.replace(',', '.'));
  if (!Number.isFinite(parsed)) return quantity;
  return parsed.toFixed(2);
}

/** Deutsches Dezimalkomma für Stundenmenge und vorbelegte Preise im Formular. */
export function displayHoursDe(quantity: string): string {
  return displayHours(quantity).replace('.', ',');
}

/**
 * Nettobetrag einer Zeitposition: gerundete Stundenmenge mal Stundensatz, auf Cent.
 * `unitPriceCents` ist der Stundensatz in Cent.
 */
export function timeLineNetCents(minutes: number, unitPriceCents: bigint): bigint {
  const hundredths = divRoundHalfAway(BigInt(minutes) * 100n, 60n);
  return divRoundHalfAway(hundredths * unitPriceCents, 100n);
}

function formatHourQuantity(value: string): string {
  const [whole, fraction = ''] = value.split('.');
  const trimmed = fraction.replace(/0+$/, '');
  return trimmed.length === 0 ? (whole ?? '0') : `${whole}.${trimmed}`;
}
