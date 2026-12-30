import type { DocumentTemplateAuditChange } from '@hp/shared';

export function mailTemplatePath(kind: string): string {
  return `/administration/vorlagen/e-mail/${kind}`;
}

export function mailTemplateState(customized: boolean): { label: string; className: string } {
  return customized
    ? { label: 'Angepasst', className: 'pill info' }
    : { label: 'Standard', className: 'pill' };
}

const LABELS: Array<[string, string]> = [
  ['subject', 'Betreff'],
  ['body', 'Text'],
  ['closing', 'Weiterer Text'],
];

export function mailTemplateAuditLines(event: DocumentTemplateAuditChange): string[] {
  if (event.after?.customized === false) return ['Auf Standard zurückgesetzt'];
  const lines = LABELS.filter(([key]) => event.after && key in event.after).map(
    ([key, label]) => `${label}: ${show(event.before?.[key])} → ${show(event.after?.[key])}`,
  );
  return lines.length > 0 ? lines : ['Änderung'];
}

function show(value: string | boolean | null | undefined): string {
  if (typeof value !== 'string' || value === '') return 'leer';
  const flat = value.replace(/\s+/g, ' ').trim();
  return flat.length > 80 ? `${flat.slice(0, 79)}…` : flat;
}

/** Links der Vorschau führen nur zu Beispieladressen und bleiben inaktiv. */
export function inertPreview(html: string): string {
  return html.replace('</head>', '<style>a{pointer-events:none}</style></head>');
}
