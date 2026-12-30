import { useState, type FormEvent } from 'react';
import {
  ANAMNESIS_DATE_MIN,
  THERAPY_CONTENT_MAX,
  THERAPY_TITLE_MAX,
  todayInBerlin,
  type TherapyPlanWrite,
} from '@hp/shared';
import { ApiError } from '../api';
import { useFormGuard } from '../components/unsaved-changes';
import { MarkdownEditor } from '../editor/MarkdownEditor';
import { FieldLabel, ValidatedForm } from '../components/validated-form';
import { pastDateError } from '../components/validation';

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
  const [title, setTitle] = useState(initial?.title ?? '');
  const [date, setDate] = useState(() => initial?.date ?? todayInBerlin());
  const [content, setContent] = useState(initial?.content ?? '');
  const [editorKey, setEditorKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const guard = useFormGuard({ title, date, content }, (saved) => {
    setTitle(saved.title);
    setDate(saved.date);
    setContent(saved.content);
    setEditorKey((key) => key + 1);
  });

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
      guard.markSaved();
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
    <ValidatedForm onSubmit={onFormSubmit}>
      {error ? <p className="banner error">{error}</p> : null}
      <div className="form-grid flat">
        <label className="span-2">
          <FieldLabel>Titel</FieldLabel>
          <input
            name="title"
            required
            maxLength={THERAPY_TITLE_MAX}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <label>
          <FieldLabel>Datum</FieldLabel>
          <input
            name="date"
            type="date"
            required
            min={ANAMNESIS_DATE_MIN}
            data-error={pastDateError(date, todayInBerlin(), 'Das Datum') ?? undefined}
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </label>
        <MarkdownEditor
          key={editorKey}
          onChange={setContent}
          area="therapieplaene"
          className="span-2"
          initial={initial?.content}
          content={content}
          maxLength={THERAPY_CONTENT_MAX}
        />
      </div>
      <div className="form-actions">
        {onCancel ? (
          <button
            type="button"
            className="button ghost"
            onClick={() => void guard.cancel(onCancel)}
            disabled={saving}
          >
            Abbrechen
          </button>
        ) : null}
        <button type="submit" className="button" disabled={saving}>
          {saving ? 'Speichert …' : submitLabel}
        </button>
      </div>
    </ValidatedForm>
  );
}

function text(value: FormDataEntryValue | null): string {
  return typeof value === 'string' ? value : '';
}
