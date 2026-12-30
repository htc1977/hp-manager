import { THERAPY_CONTENT_MAX, THERAPY_TITLE_MAX } from '@hp/shared';
import { recordedDateError } from '../anamnesis/anamnesis-rules';
import { excerptLines, stripMarkdown } from '../sessions/session-rules';

const EXCERPT_LENGTH = 140;

export type TherapyDraft = {
  title: string;
  date: string;
  content: string;
};

export type TherapyInput = {
  title: string;
  date: string;
  content: string;
};

/** Erster Verstoß oder null. `today` ist ein ISO-Datum in Europe/Berlin. */
export function therapyFieldError(input: TherapyInput, today: string): string | null {
  const title = input.title.trim();
  if (title.length === 0) return 'Der Titel fehlt.';
  if (title.length > THERAPY_TITLE_MAX) return 'Der Titel ist zu lang.';
  const dateError = recordedDateError(input.date, today);
  if (dateError) return dateError;
  const content = input.content.trim();
  if (content.length === 0) return 'Der Inhalt fehlt.';
  if (content.length > THERAPY_CONTENT_MAX) return 'Der Inhalt ist zu lang.';
  return null;
}

/** Nur aufrufen, wenn `therapyFieldError` null ist. */
export function therapyDraft(input: TherapyInput): TherapyDraft {
  return {
    title: input.title.trim(),
    date: input.date.trim(),
    content: input.content.trim(),
  };
}

export function therapyExcerpt(content: string): string {
  const flat = excerptLines(stripMarkdown(content, '· '));
  if (flat.length <= EXCERPT_LENGTH) return flat;
  return `${flat.slice(0, EXCERPT_LENGTH - 1).trimEnd()}…`;
}
