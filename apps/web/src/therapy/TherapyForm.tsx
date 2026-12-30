import { useState, type FormEvent } from 'react';
import {
  THERAPY_CONTENT_MAX,
  THERAPY_TITLE_MAX,
  todayInBerlin,
  type TherapyPlanWrite,
} from '@hp/shared';
import { ApiError } from '../api';
import { MarkdownEditor } from '../editor/MarkdownEditor';

export function TherapyForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: Partial<TherapyPlanWrite>;
  submitLabel: string;
  onSubmit: (value: TherapyPlanWrite) => Promise<void>;
  onCancel?: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const data = new FormData(event.currentTarget);
    const value: TherapyPlanWrite = {
      title: text(data.get('title')),
      date: text(data.get('date')),
      content: text(data.get('content')),
    };
    try {
      await onSubmit(value);
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Der Therapieplan konnte nicht gespeichert werden.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onFormSubmit}>
      {error ? <p className="banner error">{error}</p> : null}
      <div className="form-grid flat">
        <label className="span-2">
          Titel
          <input name="title" maxLength={THERAPY_TITLE_MAX} defaultValue={initial?.title ?? ''} />
        </label>
        <label>
          Datum
          <input name="date" type="date" defaultValue={initial?.date ?? todayInBerlin()} />
        </label>
        <MarkdownEditor
          area="therapieplaene"
          className="span-2"
          initial={initial?.content}
          maxLength={THERAPY_CONTENT_MAX}
        />
      </div>
      <div className="form-actions">
        {onCancel ? (
          <button type="button" className="button ghost" onClick={onCancel} disabled={saving}>
            Abbrechen
          </button>
        ) : null}
        <button type="submit" className="button" disabled={saving}>
          {saving ? 'Speichert …' : submitLabel}
        </button>
      </div>
    </form>
  );
}

function text(value: FormDataEntryValue | null): string {
  return typeof value === 'string' ? value : '';
}
