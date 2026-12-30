import { useState, type FormEvent } from 'react';
import {
  SESSION_CONTENT_MAX,
  SESSION_DURATION_MAX,
  todayInBerlin,
  type SessionWrite,
} from '@hp/shared';
import { ApiError } from '../api';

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
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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
    <form onSubmit={onFormSubmit}>
      {error ? <p className="banner error">{error}</p> : null}
      <div className="form-grid flat sized">
        <label className="field-medium">
          Datum
          <input name="date" type="date" defaultValue={initial?.date ?? todayInBerlin()} />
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
            Dauer
            <input
              name="durationMinutes"
              type="number"
              inputMode="numeric"
              min={1}
              max={SESSION_DURATION_MAX}
              step={1}
              defaultValue={initial?.durationMinutes ? String(initial.durationMinutes) : ''}
            />
          </label>
        </div>
        <div className="field-full timing-fields" hidden={mode !== 'clock'}>
          <label className="field-short">
            Start
            <input
              name="startsAt"
              type="time"
              defaultValue={initial?.startsAt ?? ''}
              onChange={(event) => setStartsAt(event.target.value)}
            />
          </label>
          <label className="field-short">
            Ende
            <input
              name="endsAt"
              type="time"
              defaultValue={initial?.endsAt ?? ''}
              onChange={(event) => setEndsAt(event.target.value)}
            />
          </label>
        </div>
        {hinted !== null ? <p className="field-help field-full">Dauer: {hinted} Minuten.</p> : null}
        <label className="field-full">
          Inhalt
          <textarea
            name="content"
            rows={12}
            maxLength={SESSION_CONTENT_MAX}
            defaultValue={initial?.content ?? ''}
          />
        </label>
        <p className="field-help field-full">
          Markdown: Überschriften mit #, Listen, **fett** und *kursiv*.
        </p>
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
