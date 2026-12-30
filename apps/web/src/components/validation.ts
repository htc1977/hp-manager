import { formatGermanDate } from '../patients/format';

export type FieldState = {
  /** `input.type`, `select` oder `textarea`. */
  type: string;
  value: string;
  required: boolean;
  validity: Partial<
    Pick<
      ValidityState,
      | 'valueMissing'
      | 'typeMismatch'
      | 'patternMismatch'
      | 'tooLong'
      | 'tooShort'
      | 'rangeUnderflow'
      | 'rangeOverflow'
      | 'stepMismatch'
      | 'badInput'
    >
  >;
  min?: string;
  max?: string;
  step?: string;
  minLength?: number;
  maxLength?: number;
  /** Meldung aus einer eigenen Prüfung des Formulars. */
  custom?: string | null;
  /** Eigene Meldung zu `pattern`. */
  patternMessage?: string | null;
};

const TEXT_TYPES = new Set(['text', 'email', 'url', 'tel', 'search', 'textarea']);
const DATE_TYPES = new Set(['date', 'datetime-local']);

export const MISSING_MESSAGE = 'Bitte dieses Feld ausfüllen.';
export const CHOICE_MESSAGE = 'Bitte einen Eintrag auswählen.';

/** Deutsche Meldung zu einem Feld oder null. */
export function fieldMessage(field: FieldState): string | null {
  const { validity, type } = field;
  if (validity.badInput) {
    if (type === 'number') return 'Bitte eine Zahl eingeben.';
    if (DATE_TYPES.has(type)) return 'Bitte ein vollständiges Datum eingeben.';
    if (type === 'time') return 'Bitte eine vollständige Uhrzeit eingeben.';
    return 'Die Eingabe ist ungültig.';
  }
  if (validity.valueMissing || (field.required && TEXT_TYPES.has(type) && !field.value.trim())) {
    if (type.startsWith('select') || type === 'radio') return CHOICE_MESSAGE;
    if (type === 'checkbox') return 'Bitte dieses Kästchen ankreuzen.';
    return MISSING_MESSAGE;
  }
  if (validity.typeMismatch) {
    if (type === 'email') return 'Bitte eine gültige E-Mail-Adresse eingeben.';
    if (type === 'url') return 'Bitte eine gültige Adresse mit https:// eingeben.';
    return 'Die Eingabe ist ungültig.';
  }
  if (validity.patternMismatch) {
    return field.patternMessage || 'Die Eingabe hat nicht das erwartete Format.';
  }
  if (validity.tooShort) return `Bitte mindestens ${field.minLength} Zeichen eingeben.`;
  if (validity.tooLong) return `Bitte höchstens ${field.maxLength} Zeichen eingeben.`;
  if (validity.rangeUnderflow) {
    return DATE_TYPES.has(type)
      ? `Bitte kein Datum vor dem ${limit(field.min)} wählen.`
      : `Bitte mindestens ${limit(field.min)} eingeben.`;
  }
  if (validity.rangeOverflow) {
    return DATE_TYPES.has(type)
      ? `Bitte kein Datum nach dem ${limit(field.max)} wählen.`
      : `Bitte höchstens ${limit(field.max)} eingeben.`;
  }
  if (validity.stepMismatch) {
    return type === 'number' && (field.step ?? '1') === '1'
      ? 'Bitte eine ganze Zahl eingeben.'
      : 'Dieser Wert ist hier nicht zulässig.';
  }
  return field.custom || null;
}

function limit(value = ''): string {
  return /^\d{4}-\d{2}-\d{2}/.test(value)
    ? formatGermanDate(value.slice(0, 10))
    : value.replace('.', ',');
}

/** Wie die API: mit Punkt in der Domain. Leer bleibt der Pflichtprüfung überlassen. */
export function emailError(value: string): string | null {
  const text = value.trim();
  if (!text || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return null;
  return 'Bitte eine gültige E-Mail-Adresse eingeben.';
}

export function pastDateError(value: string, today: string, subject: string): string | null {
  return value && value > today ? `${subject} liegt in der Zukunft.` : null;
}

/** Gerundete Entsprechung einer Frist in Tagen, 365 Tage je Jahr. */
export function retentionYears(days: number): string | null {
  if (!Number.isInteger(days) || days < 1 || days > 36500) return null;
  const years = Math.round((days / 365) * 10) / 10;
  const prefix = days === 1 ? '1 Tag' : `${days} Tage`;
  if (years === 0) return `${prefix}, weniger als 0,1 Jahre`;
  const shown = String(years).replace('.', ',');
  return `${prefix} ≈ ${shown} ${years === 1 ? 'Jahr' : 'Jahre'}`;
}

/** Prüft das Ende eines Zeitraums. ISO-Angaben und `HH:MM` lassen sich als Text vergleichen. */
export function endError(
  start: string,
  end: string,
  message = 'Das Ende liegt nicht nach dem Beginn.',
): string | undefined {
  return start && end && end <= start ? message : undefined;
}
