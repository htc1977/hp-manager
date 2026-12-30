import {
  ANAMNESIS_OPTION_MAX,
  ANAMNESIS_OPTIONS_MAX,
  ANAMNESIS_OPTIONS_MIN,
  anamnesisFieldTypeLabel,
  anamnesisFillStatusLabel,
  type AnamnesisAnswers,
  type AnamnesisField,
  type AnamnesisFieldType,
  type AnamnesisFillStatus,
  type AnamnesisLink,
} from '@hp/shared';
import { formatGermanDate, formatGermanTimestamp } from '../patients/format';

/** Ab dieser Länge nutzt eine Antwort die volle Breite. */
export const SHORT_ANSWER_MAX = 80;

export function answerText(field: AnamnesisField, answers: AnamnesisAnswers): string {
  const value = answers[field.key];
  if (field.type === 'multiselect') {
    return Array.isArray(value) && value.length > 0 ? value.join('\n') : '—';
  }
  if (typeof value !== 'string' || value.length === 0) return '—';
  if (field.type === 'date') return formatGermanDate(value);
  return value;
}

export function isWideAnswer(text: string): boolean {
  return text.length > SHORT_ANSWER_MAX || text.includes('\n');
}

const TONES: Record<AnamnesisFillStatus, string> = {
  practice: 'pill',
  open: 'pill warn',
  started: 'pill info',
  completed: 'pill good',
};

export function fillBadge(status: AnamnesisFillStatus): { label: string; className: string } {
  const label = anamnesisFillStatusLabel(status);
  return {
    label: label.charAt(0).toLocaleUpperCase('de-DE') + label.slice(1),
    className: TONES[status] ?? 'pill',
  };
}

export function linkText(link: AnamnesisLink): string {
  if (!link.at) return 'Kein Link vorhanden';
  const at = formatGermanTimestamp(link.at);
  if (link.state === 'valid') return `Gültig bis ${at}`;
  if (link.state === 'used') return `Eingelöst am ${at}`;
  return `Abgelaufen am ${at}`;
}

export type DraftField = {
  key: string;
  label: string;
  type: AnamnesisFieldType;
  required: boolean;
  optionsText: string;
};

export function hasOptions(type: AnamnesisFieldType): boolean {
  return type === 'select' || type === 'multiselect';
}

export function optionsOf(field: DraftField): string[] {
  if (!hasOptions(field.type)) return [];
  return field.optionsText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function fieldSummary(field: DraftField): string {
  const parts = [anamnesisFieldTypeLabel(field.type)];
  const count = optionsOf(field).length;
  if (count > 0) parts.push(count === 1 ? '1 Möglichkeit' : `${count} Möglichkeiten`);
  if (field.required) parts.push('Pflichtfeld');
  return parts.join(' · ');
}

function fold(value: string): string {
  return value.trim().toLocaleLowerCase('de-DE');
}

export function labelError(fields: DraftField[], index: number): string | undefined {
  const label = fold(fields[index]?.label ?? '');
  if (!label) return undefined;
  return fields.slice(0, index).some((field) => fold(field.label) === label)
    ? 'Diese Beschriftung gibt es in der Vorlage schon.'
    : undefined;
}

/** Dieselben Regeln wie in der API. Leer bleibt der Pflichtprüfung überlassen. */
export function optionsError(field: DraftField): string | undefined {
  if (!hasOptions(field.type) || !field.optionsText.trim()) return undefined;
  const options = optionsOf(field);
  const seen = new Set<string>();
  for (const option of options) {
    if (option.length > ANAMNESIS_OPTION_MAX) {
      return `Eine Möglichkeit hat höchstens ${ANAMNESIS_OPTION_MAX} Zeichen.`;
    }
    if (seen.has(fold(option))) return `Die Möglichkeit „${option}“ ist doppelt.`;
    seen.add(fold(option));
  }
  if (options.length < ANAMNESIS_OPTIONS_MIN) {
    return `Bitte mindestens ${ANAMNESIS_OPTIONS_MIN} Möglichkeiten angeben.`;
  }
  if (options.length > ANAMNESIS_OPTIONS_MAX) {
    return `Höchstens ${ANAMNESIS_OPTIONS_MAX} Möglichkeiten sind möglich.`;
  }
  return undefined;
}

/** Schlüssel der Felder, die beim Speichern sichtbar sein müssen. */
export function incompleteFields(fields: DraftField[]): string[] {
  return fields
    .filter(
      (field, index) =>
        !field.label.trim() ||
        labelError(fields, index) ||
        (hasOptions(field.type) && (!field.optionsText.trim() || optionsError(field))),
    )
    .map((field) => field.key);
}

/**
 * Ausgefüllte Antworten in der Reihenfolge der Felder. Leere Antworten und die Reihenfolge
 * der Eingabe zählen beim Vergleich mit dem gespeicherten Stand nicht.
 */
export function comparableAnswers(
  fields: AnamnesisField[],
  answers: AnamnesisAnswers,
): AnamnesisAnswers {
  const result: AnamnesisAnswers = {};
  for (const field of fields) {
    const value = answers[field.key];
    if (field.type === 'multiselect') {
      if (!Array.isArray(value) || value.length === 0) continue;
      result[field.key] = [
        ...field.options.filter((option) => value.includes(option)),
        ...value.filter((option) => !field.options.includes(option)),
      ];
    } else if (typeof value === 'string' && value.length > 0) {
      result[field.key] = value;
    }
  }
  return result;
}
