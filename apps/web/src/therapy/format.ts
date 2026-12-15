import type { TherapyAuditChange, TherapyAuditValue } from '@hp/shared';
import { formatGermanDate } from '../patients/format';

const fieldOrder = ['date', 'title', 'content'] as const;

const fieldLabels: Record<(typeof fieldOrder)[number], string> = {
  date: 'Datum',
  title: 'Titel',
  content: 'Inhalt',
};

export function therapyAuditLines(event: TherapyAuditChange): string[] {
  if (!event.before && event.after) return ['Therapieplan angelegt'];
  const present = new Set([...Object.keys(event.before ?? {}), ...Object.keys(event.after ?? {})]);
  const lines = fieldOrder
    .filter((key) => present.has(key))
    .map((key) => {
      if (key === 'content') return 'Inhalt geändert';
      return `${fieldLabels[key]}: ${show(key, event.before?.[key])} → ${show(key, event.after?.[key])}`;
    });
  return lines.length > 0 ? lines : ['Änderung'];
}

function show(key: string, value: TherapyAuditValue | undefined): string {
  if (value === undefined || value === null || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'ja' : 'nein';
  if (key === 'date') return formatGermanDate(value);
  return value;
}
