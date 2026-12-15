import { useEffect, useState, type FormEvent } from 'react';
import type { AppointmentWrite, PatientOption } from '@hp/shared';
import { ApiError, api } from '../api';

export function AppointmentForm({
  initial,
  patientName,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: Partial<AppointmentWrite> & { patientName?: string };
  patientName?: string;
  submitLabel: string;
  onSubmit: (value: AppointmentWrite) => Promise<void>;
  onCancel?: () => void;
}) {
  const [options, setOptions] = useState<PatientOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const patientId = initial?.patientId;

  useEffect(() => {
    const controller = new AbortController();
    api<PatientOption[]>('/api/patients/options', { signal: controller.signal })
      .then(setOptions)
      .catch(() => setOptions([]));
    return () => controller.abort();
  }, []);

  const choices =
    patientId && !options.some((option) => option.id === patientId)
      ? [
          { id: patientId, name: patientName ?? initial?.patientName ?? 'Patient', email: '' },
          ...options,
        ]
      : options;

  async function onFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const data = new FormData(event.currentTarget);
    const value: AppointmentWrite = {
      patientId: Number(data.get('patientId')),
      title: text(data.get('title')),
      startsAt: text(data.get('startsAt')),
      endsAt: text(data.get('endsAt')),
      location: text(data.get('location')),
      notes: text(data.get('notes')),
    };
    try {
      await onSubmit(value);
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Der Termin konnte nicht gespeichert werden.',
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
          Patient
          <select name="patientId" required defaultValue={patientId ?? ''}>
            <option value="" disabled>
              Patient wählen
            </option>
            {choices.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
        </label>
        <label className="span-2">
          Titel
          <input name="title" required maxLength={200} defaultValue={initial?.title ?? ''} />
        </label>
        <label>
          Beginn
          <input
            name="startsAt"
            type="datetime-local"
            required
            defaultValue={initial?.startsAt ?? ''}
          />
        </label>
        <label>
          Ende
          <input
            name="endsAt"
            type="datetime-local"
            required
            defaultValue={initial?.endsAt ?? ''}
          />
        </label>
        <label className="span-2">
          Ort
          <input name="location" maxLength={200} defaultValue={initial?.location ?? ''} />
        </label>
        <label className="span-2">
          Notiz
          <textarea name="notes" maxLength={4000} defaultValue={initial?.notes ?? ''} />
        </label>
      </div>
      <div className="form-actions">
        {onCancel ? (
          <button type="button" className="button ghost" onClick={onCancel}>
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
  return typeof value === 'string' ? value.trim() : '';
}
