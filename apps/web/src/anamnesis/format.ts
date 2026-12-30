import type { AnamnesisAuditChange, AnamnesisAuditValue, AnamnesisField } from '@hp/shared';
import { formatGermanDate, formatGermanTimestamp } from '../patients/format';

const fixedLabels: Record<string, string> = {
  date: 'Datum',
  templateName: 'Vorlage',
  name: 'Name',
  active: 'Aktiv',
  fields: 'Felder',
  versionAt: 'Version',
};

export function anamnesisAuditLines(
  event: AnamnesisAuditChange,
  fields: AnamnesisField[] = [],
): string[] {
  if (!event.before && event.after) {
    if (event.after.versionAt) return ['Version angelegt'];
    if (typeof event.after.linkRecipient === 'string') {
      const until = event.after.linkExpiresAt;
      return [
        `Link erneut an ${event.after.linkRecipient} gesendet${
          typeof until === 'string' ? `, gültig bis ${formatGermanTimestamp(until)}` : ''
        }`,
      ];
    }
    return [event.after.templateName ? 'Anamnese angelegt' : 'Vorlage angelegt'];
  }
  const labels = { ...fixedLabels };
  for (const field of fields) labels[field.key] = field.label;
  const present = new Set([...Object.keys(event.before ?? {}), ...Object.keys(event.after ?? {})]);
  const preferred = [
    'name',
    'active',
    'date',
    'templateName',
    'fields',
    ...fields.map((field) => field.key),
  ];
  const ordered = [
    ...preferred.filter((key) => present.has(key)),
    ...[...present].filter((key) => !preferred.includes(key)),
  ];
  const lines = ordered.map((key) =>
    line(key, labels[key] ?? key, event.before?.[key], event.after?.[key], fields),
  );
  return lines.length > 0 ? lines : ['Änderung'];
}

function line(
  key: string,
  label: string,
  before: AnamnesisAuditValue | undefined,
  after: AnamnesisAuditValue | undefined,
  fields: AnamnesisField[],
): string {
  if (key === 'fields' || isLong(before) || isLong(after)) return `${label} geändert`;
  return `${label}: ${show(key, before, fields)} → ${show(key, after, fields)}`;
}

function isLong(value: AnamnesisAuditValue | undefined): boolean {
  return typeof value === 'string' && value.length > 200;
}

function show(
  key: string,
  value: AnamnesisAuditValue | undefined,
  fields: AnamnesisField[],
): string {
  if (value === undefined || value === null || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'ja' : 'nein';
  if (key === 'versionAt') return formatGermanTimestamp(value);
  const dated =
    key === 'date' || fields.some((field) => field.key === key && field.type === 'date');
  if (dated && /^\d{4}-\d{2}-\d{2}$/.test(value)) return formatGermanDate(value);
  return value;
}
