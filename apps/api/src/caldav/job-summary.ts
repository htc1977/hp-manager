import { HttpException } from '@nestjs/common';

export type JobSummary = {
  created: number;
  updated: number;
  external: number;
  warnings: string[];
  notes: string[];
  failed: boolean;
  failure: string | null;
};

export function emptySummary(): JobSummary {
  return {
    created: 0,
    updated: 0,
    external: 0,
    warnings: [],
    notes: [],
    failed: false,
    failure: null,
  };
}

export function summaryStatus(
  summary: JobSummary,
): 'succeeded' | 'succeeded_with_warnings' | 'failed' {
  if (summary.failed) return 'failed';
  if (summary.warnings.length > 0) return 'succeeded_with_warnings';
  return 'succeeded';
}

export function summaryText(summary: JobSummary): string {
  const head = summary.failed
    ? 'Abgleich fehlgeschlagen.'
    : `Abgleich abgeschlossen. Angelegt: ${summary.created}, aktualisiert: ${summary.updated}, extern geändert: ${summary.external}.`;
  const lines = [head, ...summary.notes, ...summary.warnings];
  if (summary.failure) lines.push(summary.failure);
  return lines.join('\n');
}

export function failureText(error: unknown): string {
  if (error instanceof HttpException) {
    const response = error.getResponse();
    if (typeof response === 'string') return response;
    if (typeof response === 'object' && response && 'message' in response) {
      const message = (response as { message: unknown }).message;
      if (Array.isArray(message))
        return message.filter((entry) => typeof entry === 'string').join(' ');
      if (typeof message === 'string') return message;
    }
  }
  if (error instanceof Error && error.message.trim().length > 0) return error.message;
  return 'unbekannter Fehler';
}
