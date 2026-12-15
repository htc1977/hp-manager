import {
  documentTemplateKindLabel,
  type DocumentTemplateAuditChange,
  type DocumentTemplateAuditValue,
} from '@hp/shared';

const labels: Record<string, string> = {
  kind: 'Art',
  name: 'Name',
  body: 'Text',
  active: 'Aktiv',
};

export function templateAuditLines(event: DocumentTemplateAuditChange): string[] {
  if (!event.before && event.after) return ['Vorlage angelegt'];
  if (event.before && !event.after) return ['Vorlage entfernt'];
  const present = new Set([...Object.keys(event.before ?? {}), ...Object.keys(event.after ?? {})]);
  const ordered = ['kind', 'name', 'active', 'body'].filter((key) => present.has(key));
  const lines = ordered.map((key) =>
    line(labels[key] ?? key, event.before?.[key], event.after?.[key], key),
  );
  return lines.length > 0 ? lines : ['Änderung'];
}

function line(
  label: string,
  before: DocumentTemplateAuditValue | undefined,
  after: DocumentTemplateAuditValue | undefined,
  key: string,
): string {
  return `${label}: ${show(before, key)} → ${show(after, key)}`;
}

function show(value: DocumentTemplateAuditValue | undefined, key: string): string {
  if (value === undefined || value === null || value === '') return 'leer';
  if (typeof value === 'boolean') return value ? 'ja' : 'nein';
  if (key === 'kind') return documentTemplateKindLabel(value);
  if (key === 'body') return clip(value);
  return value;
}

function clip(value: string): string {
  const flat = value.replace(/\s+/g, ' ').trim();
  return flat.length > 80 ? `${flat.slice(0, 79)}…` : flat;
}
