import { useState, type FormEvent } from 'react';
import {
  SESSION_CONTENT_MAX,
  SESSION_DURATION_MAX,
  todayInBerlin,
  type SessionWrite,
} from '@hp/shared';
import { ApiError } from '../api';
import { useFormGuard } from '../components/unsaved-changes';
import { MarkdownEditor } from '../editor/MarkdownEditor';
import { FieldLabel, ValidatedForm, UnitInput } from '../components/validated-form';
import { endError, pastDateError } from '../components/validation';

type TimingMode = 'duration' | 'clock';

export function SessionForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: Partial<SessionWrite> & { startsAt?: string | null; endsAt?: string | null };
  submitLabel: string;
  onSubmit: (value: SessionWrite) => Promise<void>;
  onCancel?: () => void;
}) {
  const timed = Boolean(initial?.startsAt && initial?.endsAt);
  const [mode, setMode] = useState<TimingMode>(timed ? 'clock' : 'duration');
  const [startsAt, setStartsAt] = useState(initial?.startsAt ?? '');
  const [endsAt, setEndsAt] = useState(initial?.endsAt ?? '');
  const [date, setDate] = useState(() => initial?.date ?? todayInBerlin());
  const [duration, setDuration] = useState(
    initial?.durationMinutes ? String(initial.durationMinutes) : '',
  );
  const [content, setContent] = useState(initial?.content ?? '');
  const [editorKey, setEditorKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const guard = useFormGuard({ mode, date, duration, startsAt, endsAt, content }, (saved) => {
    setMode(saved.mode);
    setDate(saved.date);
    setDuration(saved.duration);
    setStartsAt(saved.startsAt);
    setEndsAt(saved.endsAt);
    setContent(saved.content);
    setEditorKey((key) => key + 1);
  });

  async function onFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const data = new FormData(event.currentTarget);
    const value: SessionWrite = {
      date: text(data.get('date')),
      durationMinutes:
        mode === 'duration' ? durationNumber(text(data.get('durationMinutes'))) : null,
      startsAt: mode === 'clock' ? clock(text(data.get('startsAt'))) : null,
      endsAt: mode === 'clock' ? clock(text(data.get('endsAt'))) : null,
      content: text(data.get('content')),
    };
    try {
      await onSubmit(value);
      guard.markSaved();
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Die Sitzung konnte nicht gespeichert werden.',
      );
    } finally {
      setSaving(false);
    }
  }

  const hinted = mode === 'clock' ? minutesBetween(startsAt, endsAt) : null;

  return (
    <ValidatedForm onSubmit={onFormSubmit}>
      {error ? <p className="banner error">{error}</p> : null}
      <div className="form-grid flat sized">
        <label className="field-medium">
          <FieldLabel>Datum</FieldLabel>
          <input
            name="date"
            type="date"
            required
            min="1900-01-01"
            data-error={pastDateError(date, todayInBerlin(), 'Das Datum') ?? undefined}
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </label>
        <fieldset className="field-full timing">
          <legend>Zeit</legend>
          <label className="checkline">
            <input
              type="radio"
              name="timing"
              value="duration"
              checked={mode === 'duration'}
              onChange={() => setMode('duration')}
            />
            Dauer in Minuten
          </label>
          <label className="checkline">
            <input
              type="radio"
              name="timing"
              value="clock"
              checked={mode === 'clock'}
              onChange={() => setMode('clock')}
            />
            Start und Ende
          </label>
        </fieldset>
        <div className="field-full timing-fields" hidden={mode !== 'duration'}>
          <label className="field-short">
            <FieldLabel>Dauer</FieldLabel>
            <UnitInput unit="Min.">
              <input
                name="durationMinutes"
                required
                type="number"
                inputMode="numeric"
                min={1}
                max={SESSION_DURATION_MAX}
                step={1}
                value={duration}
                onChange={(event) => setDuration(event.target.value)}
              />
            </UnitInput>
          </label>
        </div>
        <div className="field-full timing-fields" hidden={mode !== 'clock'}>
          <label className="field-short">
            <FieldLabel>Start</FieldLabel>
            <input
              name="startsAt"
              type="time"
              required
              value={startsAt}
              onChange={(event) => setStartsAt(event.target.value)}
            />
          </label>
          <label className="field-short">
            <FieldLabel>Ende</FieldLabel>
            <input
              name="endsAt"
              type="time"
              required
              data-error={endError(startsAt, endsAt, 'Die Endzeit liegt nicht nach der Startzeit.')}
              value={endsAt}
              onChange={(event) => setEndsAt(event.target.value)}
            />
          </label>
        </div>
        {hinted !== null ? <p className="field-help field-full">Dauer: {hinted} Minuten.</p> : null}
        <MarkdownEditor
          key={editorKey}
          onChange={setContent}
          area="sitzungen"
          className="field-full"
          initial={initial?.content}
          content={content}
          maxLength={SESSION_CONTENT_MAX}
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

function durationNumber(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function clock(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed.slice(0, 5);
}

function minutesBetween(start: string, end: string): number | null {
  const matchStart = /^(\d{2}):(\d{2})/.exec(start);
  const matchEnd = /^(\d{2}):(\d{2})/.exec(end);
  if (!matchStart || !matchEnd) return null;
  const minutes =
    Number(matchEnd[1]) * 60 +
    Number(matchEnd[2]) -
    (Number(matchStart[1]) * 60 + Number(matchStart[2]));
  return minutes > 0 ? minutes : null;
}
