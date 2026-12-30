import { SESSION_CONTENT_MAX, SESSION_DURATION_MAX, type SessionBillingStatus } from '@hp/shared';
import { isCalendarDate } from '../patients/patient-rules';

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const EARLIEST_SESSION_DATE = '1900-01-01';
const EXCERPT_LENGTH = 140;

export type SessionInput = {
  date: string;
  durationMinutes: number | null;
  startsAt: string | null;
  endsAt: string | null;
  content: string;
  billingStatus?: string | null;
};

export type SessionDraft = {
  date: string;
  /** Leer, wenn Start und Ende die Dauer ergeben. */
  durationMinutes: number | null;
  startsAt: string | null;
  endsAt: string | null;
  content: string;
  billingStatus: SessionBillingStatus;
};

/** Erster Verstoß oder null. `today` ist ein ISO-Datum in Europe/Berlin. */
export function sessionFieldError(input: SessionInput, today: string): string | null {
  return (
    dateError(input.date, today) ??
    timingError(input) ??
    contentError(input.content) ??
    billingError(input.billingStatus)
  );
}

export function sessionDraft(input: SessionInput, fallback: SessionBillingStatus): SessionDraft {
  const timed = input.startsAt !== null && input.endsAt !== null;
  const billingStatus =
    input.billingStatus === 'billed' || input.billingStatus === 'unbilled'
      ? input.billingStatus
      : fallback;
  return {
    date: input.date,
    durationMinutes: timed ? null : input.durationMinutes,
    startsAt: timed ? input.startsAt : null,
    endsAt: timed ? input.endsAt : null,
    content: input.content.trim(),
    billingStatus,
  };
}

/** Minuten, die gespeichert werden. Bei einer Uhrzeit ist das die Differenz. */
export function storedDuration(draft: SessionDraft): number {
  if (draft.startsAt !== null && draft.endsAt !== null) {
    return clockMinute(draft.endsAt) - clockMinute(draft.startsAt);
  }
  if (draft.durationMinutes === null) {
    throw new Error('Dauer fehlt');
  }
  return draft.durationMinutes;
}

/** Entfernt Markdown-Syntax. Dieselben Zeichen im Fließtext („#106“, „a_b“, „2 * 3“) bleiben. */
export function stripMarkdown(content: string, bullet: string): string {
  // Maskierte Zeichen und Zeichenreferenzen werden vorübergehend ersetzt, damit sie nicht als Syntax gelten.
  const literals: string[] = [];
  const keep = (literal: string) => `\uE000${literals.push(literal) - 1}\uE001`;
  return (
    content
      .replace(/[\uE000\uE001]/g, '')
      .replace(/\r\n?/g, '\n')
      .replace(
        /\\([!-/:-@[-`{-~\n])|&#(?:[xX]([0-9a-fA-F]{1,6})|(\d{1,7}));/g,
        (match, escaped?: string, hex?: string, decimal?: string) => {
          if (escaped === '\n') return '\n';
          if (escaped !== undefined) return keep(escaped);
          const code = hex !== undefined ? parseInt(hex, 16) : Number(decimal);
          if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return match;
          return keep(String.fromCodePoint(code));
        },
      )
      .replace(/^[ \t]*(?:```|~~~)[^\n]*$/gm, ' ')
      .replace(/^[ \t]*(?:>[ \t]?)+/gm, '')
      .replace(/^[ \t]*([*_-])(?:[ \t]*\1){2,}[ \t]*$/gm, ' ')
      .replace(/^[ \t]*#{1,6}(?:[ \t]+|$)/gm, '')
      .replace(/^[ \t]*[-*+][ \t]+/gm, bullet)
      .replace(
        /!?\[([^[\]\n]*)\]\((?:<[^<>\n]*>|[^()\s]*)(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'))?\)/g,
        '$1',
      )
      .replace(/<((?:https?|mailto):[^\s<>]+|[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)>/gi, '$1')
      .replace(/`([^`\n]+)`/g, '$1')
      .replace(/~~(?=[^\s~])([^~\n]*?[^\s~])~~/g, '$1')
      // Unterstriche zuerst: Der Editor schreibt „**zwei**_drei_“.
      .replace(
        /(?<![\p{L}\p{N}_])(_{1,3})(?=[^\s_])((?:[^_\n]|\n(?![ \t]*\n))*?[^\s_])\1(?![\p{L}\p{N}_])/gu,
        '$2',
      )
      .replace(/\*\*\*(?=[^\s*])((?:[^*\n]|\n(?![ \t]*\n))*?[^\s*])\*\*\*/g, '$1')
      .replace(
        /\*\*(?=[^\s*])((?:[^*\n]|\n(?![ \t]*\n)|\*[^*\n]{1,200}\*){0,2000}?[^\s])\*\*/g,
        '$1',
      )
      .replace(/(?<!\*)\*(?=[^\s*])((?:[^*\n]|\n(?![ \t]*\n))*?[^\s*])\*(?!\*)/g, '$1')
      .replace(/\uE000(\d+)\uE001/g, (_, index: string) => literals[Number(index)] ?? '')
  );
}

/** Behält Zeilenumbrüche, fasst Leerraum in der Zeile und Leerzeilen zusammen. */
export function excerptLines(text: string): string {
  return text
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n\s*/g, '\n')
    .trim();
}

export function sessionExcerpt(content: string): string {
  const flat = excerptLines(stripMarkdown(content, '· '));
  if (flat.length <= EXCERPT_LENGTH) return flat;
  return `${flat.slice(0, EXCERPT_LENGTH - 1).trimEnd()}…`;
}

export function sessionListError(input: {
  from: string | null;
  to: string | null;
  billing: string;
}): string | null {
  if (input.from !== null && !isCalendarDate(input.from)) return 'Der Zeitraum ist ungültig.';
  if (input.to !== null && !isCalendarDate(input.to)) return 'Der Zeitraum ist ungültig.';
  if (input.from !== null && input.to !== null && input.from > input.to) {
    return 'Der Zeitraum ist ungültig.';
  }
  if (input.billing !== 'unbilled' && input.billing !== 'billed' && input.billing !== 'all') {
    return 'Der Abrechnungsstatus ist ungültig.';
  }
  return null;
}

/** Startminute ab Mitternacht. Ohne Uhrzeit −1, damit sie nach terminierten Sitzungen sortieren. */
export function clockMinute(startsAt: string | null): number {
  if (startsAt === null) return -1;
  const match = TIME.exec(startsAt);
  if (!match) return -1;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Neueste zuerst: Datum, dann Startzeit, dann Id. */
export function newestFirst<T extends { date: string; startsAt: string | null; id: number }>(
  left: T,
  right: T,
): number {
  if (left.date !== right.date) return left.date < right.date ? 1 : -1;
  const minute = clockMinute(right.startsAt) - clockMinute(left.startsAt);
  if (minute !== 0) return minute;
  return right.id - left.id;
}

function dateError(value: string, today: string): string | null {
  if (value.length === 0) return 'Das Datum fehlt.';
  if (!isCalendarDate(value) || value < EARLIEST_SESSION_DATE) return 'Das Datum ist ungültig.';
  if (value > today) return 'Das Datum liegt in der Zukunft.';
  return null;
}

function timingError(input: SessionInput): string | null {
  const hasDuration = input.durationMinutes !== null;
  const hasStart = input.startsAt !== null && input.startsAt.length > 0;
  const hasEnd = input.endsAt !== null && input.endsAt.length > 0;
  if (hasDuration && (hasStart || hasEnd)) return 'Dauer und Uhrzeit schließen sich aus.';
  if (!hasDuration && !hasStart && !hasEnd) return 'Die Dauer oder die Uhrzeit fehlt.';
  if (hasDuration) return durationError(input.durationMinutes);
  if (hasStart !== hasEnd) return 'Start und Ende gehören zusammen.';
  if (!isTime(input.startsAt) || !isTime(input.endsAt)) return 'Die Uhrzeit ist ungültig.';
  if (clockMinute(input.endsAt) <= clockMinute(input.startsAt)) {
    return 'Die Endzeit liegt nicht nach der Startzeit.';
  }
  return null;
}

function durationError(value: number | null): string | null {
  if (value === null || !Number.isInteger(value) || value < 1 || value > SESSION_DURATION_MAX) {
    return 'Die Dauer ist ungültig.';
  }
  return null;
}

function contentError(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) return 'Der Inhalt fehlt.';
  if (trimmed.length > SESSION_CONTENT_MAX) return 'Der Inhalt ist zu lang.';
  return null;
}

function billingError(value: string | null | undefined): string | null {
  if (value === undefined || value === null || value.length === 0) return null;
  if (value !== 'unbilled' && value !== 'billed') return 'Der Abrechnungsstatus ist ungültig.';
  return null;
}

function isTime(value: string | null): value is string {
  return value !== null && TIME.test(value);
}
