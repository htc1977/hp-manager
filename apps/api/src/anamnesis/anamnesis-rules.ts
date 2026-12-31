import {
  ANAMNESIS_DATE_MAX,
  ANAMNESIS_DATE_MIN,
  ANAMNESIS_FIELDS_MAX,
  ANAMNESIS_LABEL_MAX,
  ANAMNESIS_NAME_MAX,
  ANAMNESIS_OPTION_MAX,
  ANAMNESIS_OPTIONS_MAX,
  ANAMNESIS_OPTIONS_MIN,
  ANAMNESIS_TEXT_MAX,
  anamnesisFieldTypeLabel,
  isAnamnesisFieldType,
  type AnamnesisAnswers,
  type AnamnesisField,
  type AnamnesisFieldType,
} from '@hp/shared';
import { isCalendarDate } from '../patients/patient-rules';

const FIELD_KEY = /^f[1-9]\d{0,5}$/;
const EXCERPT_LENGTH = 140;

export type TemplateDraft = {
  name: string;
  fields: AnamnesisField[];
};

export type AnamnesisDraft = {
  date: string;
  answers: AnamnesisAnswers;
};

/** Erster Verstoß an der Vorlage oder null. */
export function templateError(name: string, fields: unknown): string | null {
  const trimmed = name.trim();
  if (trimmed.length === 0) return 'Der Name fehlt.';
  if (trimmed.length > ANAMNESIS_NAME_MAX) return 'Der Name ist zu lang.';
  return fieldsError(fields);
}

/** Nur aufrufen, wenn `templateError` null ist. */
export function templateDraft(name: string, fields: unknown): TemplateDraft {
  return { name: name.trim(), fields: normalizeFields(fields) };
}

/** Erster Verstoß an Datum oder Antworten oder null. `today` ist ein ISO-Datum in Europe/Berlin. */
export function answersError(
  fields: AnamnesisField[],
  date: string,
  answers: unknown,
  today: string,
): string | null {
  return recordedDateError(date, today) ?? answersOnlyError(fields, answers, true);
}

/**
 * Verstoß an einer Zwischenantwort oder null.
 * Pflichtfelder dürfen leer sein. Ein gesetzter Wert muss zum Feldtyp passen.
 */
export function workingAnswersError(fields: AnamnesisField[], answers: unknown): string | null {
  return answersOnlyError(fields, answers, false);
}

/** Verstoß beim Abschließen. Jede Pflichtantwort muss gefüllt sein. */
export function completedAnswersError(fields: AnamnesisField[], answers: unknown): string | null {
  return answersOnlyError(fields, answers, true);
}

/** Leere Antworten zu den Feldern. Pflichtfelder bleiben leer. */
export function emptyAnswers(fields: AnamnesisField[]): AnamnesisAnswers {
  return normalizeAnswers(fields, {});
}

/** Nur aufrufen, wenn `workingAnswersError` null ist. */
export function workingAnswers(fields: AnamnesisField[], answers: unknown): AnamnesisAnswers {
  return normalizeAnswers(fields, answers);
}

/** Nur aufrufen, wenn `answersError` null ist. */
export function anamnesisDraft(
  date: string,
  fields: AnamnesisField[],
  answers: unknown,
): AnamnesisDraft {
  return { date: date.trim(), answers: normalizeAnswers(fields, answers) };
}

export function recordedDateError(date: string, today: string): string | null {
  const trimmed = date.trim();
  if (trimmed.length === 0) return 'Das Datum fehlt.';
  if (!isCalendarDate(trimmed) || trimmed < ANAMNESIS_DATE_MIN) return 'Das Datum ist ungültig.';
  if (trimmed > today) return 'Das Datum liegt in der Zukunft.';
  return null;
}

export function parseStoredFields(value: unknown): AnamnesisField[] {
  if (fieldsError(value)) throw new Error('Gespeicherte Felder sind ungültig.');
  return normalizeFields(value);
}

export function parseStoredAnswers(fields: AnamnesisField[], value: unknown): AnamnesisAnswers {
  if (answersOnlyError(fields, value, false))
    throw new Error('Gespeicherte Antworten sind ungültig.');
  return normalizeAnswers(fields, value);
}

/** Lesbare Antwort. Mehrfachauswahl steht in der Reihenfolge der Vorlage. */
export function answerText(field: AnamnesisField, answers: AnamnesisAnswers): string {
  const value = answers[field.key];
  if (field.type === 'multiselect') return Array.isArray(value) ? value.join(' · ') : '';
  return typeof value === 'string' ? value : '';
}

export function anamnesisExcerpt(fields: AnamnesisField[], answers: AnamnesisAnswers): string {
  const text = fields.find(
    (field) => field.type === 'text' && answerText(field, answers).trim().length > 0,
  );
  if (!text) return '';
  const flat = answerText(text, answers).replace(/\s+/g, ' ').trim();
  if (flat.length <= EXCERPT_LENGTH) return flat;
  return `${flat.slice(0, EXCERPT_LENGTH - 1)}…`;
}

export function fieldsSummary(fields: AnamnesisField[]): string {
  return fields
    .map((field) => {
      const kind = anamnesisFieldTypeLabel(field.type);
      const required = field.required ? ', Pflicht' : '';
      const options = field.options.length > 0 ? `: ${field.options.join(' · ')}` : '';
      return `${field.label} (${kind}${required}${options})`;
    })
    .join('; ');
}

function fieldsError(fields: unknown): string | null {
  if (!Array.isArray(fields)) return 'Die Felder fehlen.';
  if (fields.length === 0) return 'Die Vorlage braucht mindestens ein Feld.';
  if (fields.length > ANAMNESIS_FIELDS_MAX) return 'Die Vorlage hat zu viele Felder.';
  const labels = new Set<string>();
  const keys = new Set<string>();
  for (const field of fields) {
    const error = fieldError(field, labels, keys);
    if (error) return error;
  }
  return null;
}

function fieldError(field: unknown, labels: Set<string>, keys: Set<string>): string | null {
  if (!isRecord(field)) return 'Ein Feld ist ungültig.';
  if (typeof field.label !== 'string') return 'Eine Beschriftung fehlt.';
  const label = field.label.trim();
  if (label.length === 0) return 'Eine Beschriftung fehlt.';
  if (label.length > ANAMNESIS_LABEL_MAX) return 'Eine Beschriftung ist zu lang.';
  const folded = label.toLocaleLowerCase('de-DE');
  if (labels.has(folded)) return `Die Beschriftung „${label}“ ist doppelt.`;
  labels.add(folded);
  if (typeof field.type !== 'string' || !isAnamnesisFieldType(field.type)) {
    return 'Der Feldtyp ist ungültig.';
  }
  if (typeof field.required !== 'boolean') return 'Die Pflichtangabe ist ungültig.';
  const keyError = keyErrorOf(field.key, keys);
  if (keyError) return keyError;
  return optionsError(field.type, field.options);
}

function keyErrorOf(key: unknown, keys: Set<string>): string | null {
  if (key === undefined || key === null || key === '') return null;
  if (typeof key !== 'string' || !FIELD_KEY.test(key)) return 'Ein Feldschlüssel ist ungültig.';
  if (keys.has(key)) return 'Ein Feldschlüssel ist doppelt.';
  keys.add(key);
  return null;
}

function optionsError(type: AnamnesisFieldType, options: unknown): string | null {
  if (type === 'text' || type === 'date') {
    if (options === undefined || options === null || Array.isArray(options)) return null;
    return 'Die Möglichkeiten sind ungültig.';
  }
  if (!Array.isArray(options)) return 'Die Möglichkeiten fehlen.';
  const seen = new Set<string>();
  let count = 0;
  for (const option of options) {
    if (typeof option !== 'string') return 'Die Möglichkeiten sind ungültig.';
    const trimmed = option.trim();
    if (trimmed.length === 0) continue;
    if (trimmed.length > ANAMNESIS_OPTION_MAX) return 'Eine Möglichkeit ist zu lang.';
    const folded = trimmed.toLocaleLowerCase('de-DE');
    if (seen.has(folded)) return `Die Möglichkeit „${trimmed}“ ist doppelt.`;
    seen.add(folded);
    count += 1;
  }
  if (count < ANAMNESIS_OPTIONS_MIN) return 'Die Auswahl braucht mindestens zwei Möglichkeiten.';
  if (count > ANAMNESIS_OPTIONS_MAX) return 'Ein Feld hat zu viele Möglichkeiten.';
  return null;
}

function normalizeFields(fields: unknown): AnamnesisField[] {
  const list = fields as Record<string, unknown>[];
  const used = new Set<string>();
  for (const field of list) {
    if (typeof field.key === 'string' && FIELD_KEY.test(field.key)) used.add(field.key);
  }
  return list.map((field) => {
    const type = field.type as AnamnesisFieldType;
    const key =
      typeof field.key === 'string' && FIELD_KEY.test(field.key) ? field.key : freshKey(used);
    const options =
      type === 'select' || type === 'multiselect'
        ? (field.options as string[])
            .map((option) => option.trim())
            .filter((option) => option.length > 0)
        : [];
    return {
      key,
      label: (field.label as string).trim(),
      type,
      required: field.required as boolean,
      options,
    };
  });
}

function freshKey(used: Set<string>): string {
  let number = 1;
  while (used.has(`f${number}`)) number += 1;
  const key = `f${number}`;
  used.add(key);
  return key;
}

function answersOnlyError(
  fields: AnamnesisField[],
  answers: unknown,
  requireFilled: boolean,
): string | null {
  if (!isRecord(answers)) return 'Die Antworten sind ungültig.';
  for (const field of fields) {
    const error = oneAnswerError(field, answers[field.key], requireFilled);
    if (error) return error;
  }
  return null;
}

function oneAnswerError(
  field: AnamnesisField,
  value: unknown,
  requireFilled: boolean,
): string | null {
  if (field.type === 'multiselect') return multiError(field, value, requireFilled);
  if (value === undefined || value === null || value === '') {
    return requireFilled && field.required ? `„${field.label}“ fehlt.` : null;
  }
  if (typeof value !== 'string') return `„${field.label}“ ist ungültig.`;
  const trimmed = value.trim();
  if (trimmed.length === 0)
    return requireFilled && field.required ? `„${field.label}“ fehlt.` : null;
  if (field.type === 'text') {
    return trimmed.length > ANAMNESIS_TEXT_MAX ? `„${field.label}“ ist zu lang.` : null;
  }
  if (field.type === 'select') {
    return field.options.includes(trimmed)
      ? null
      : `„${field.label}“ enthält eine unbekannte Auswahl.`;
  }
  if (!isCalendarDate(trimmed) || trimmed < ANAMNESIS_DATE_MIN || trimmed > ANAMNESIS_DATE_MAX) {
    return `„${field.label}“ ist kein gültiges Datum.`;
  }
  return null;
}

function multiError(field: AnamnesisField, value: unknown, requireFilled: boolean): string | null {
  if (value === undefined || value === null) {
    return requireFilled && field.required ? `„${field.label}“ fehlt.` : null;
  }
  if (!Array.isArray(value)) return `„${field.label}“ ist ungültig.`;
  if (value.length === 0) return requireFilled && field.required ? `„${field.label}“ fehlt.` : null;
  const seen = new Set<string>();
  for (const entry of value) {
    if (typeof entry !== 'string') return `„${field.label}“ ist ungültig.`;
    const trimmed = entry.trim();
    if (!field.options.includes(trimmed)) {
      return `„${field.label}“ enthält eine unbekannte Auswahl.`;
    }
    if (seen.has(trimmed)) return `„${field.label}“ enthält eine doppelte Auswahl.`;
    seen.add(trimmed);
  }
  return null;
}

function normalizeAnswers(fields: AnamnesisField[], answers: unknown): AnamnesisAnswers {
  const source = answers as Record<string, unknown>;
  const result: AnamnesisAnswers = {};
  for (const field of fields) {
    result[field.key] = normalizeOne(field, source[field.key]);
  }
  return result;
}

function normalizeOne(field: AnamnesisField, value: unknown): string | string[] {
  if (field.type === 'multiselect') {
    const selected = new Set(
      Array.isArray(value)
        ? value
            .filter((entry): entry is string => typeof entry === 'string')
            .map((entry) => entry.trim())
        : [],
    );
    return field.options.filter((option) => selected.has(option));
  }
  return typeof value === 'string' ? value.trim() : '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
