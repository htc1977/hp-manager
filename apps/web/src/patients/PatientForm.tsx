import { useState, type FormEvent } from 'react';
import { PATIENT_GENDERS, type PatientWrite } from '@hp/shared';
import { ApiError } from '../api';
import { useFormGuard } from '../components/unsaved-changes';

const emptyPatient: PatientWrite = {
  name: '',
  salutation: '',
  street: '',
  houseNumber: '',
  postalCode: '',
  city: '',
  email: '',
  phone: '',
  birthDate: '',
  gender: '',
  notes: '',
};

const writeFields = Object.keys(emptyPatient) as (keyof PatientWrite)[];

/** Nur die schreibbaren Felder. Detailantworten enthalten Id, Audit und Kennzahlen. */
function toWrite(initial?: Partial<PatientWrite>): PatientWrite {
  const value = { ...emptyPatient };
  if (!initial) return value;
  for (const key of writeFields) {
    const next = initial[key];
    if (typeof next === 'string') value[key] = next;
  }
  return value;
}

export function PatientForm({
  initial,
  submitLabel,
  readOnly = false,
  onSubmit,
}: {
  initial?: Partial<PatientWrite>;
  submitLabel: string;
  readOnly?: boolean;
  onSubmit: (value: PatientWrite) => Promise<void>;
}) {
  const [value, setValue] = useState<PatientWrite>(() => toWrite(initial));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const guard = useFormGuard(value, setValue);

  function setField(field: keyof PatientWrite, next: string) {
    setValue((current) => ({ ...current, [field]: next }));
  }

  async function onFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSubmit(toWrite(value));
      guard.markSaved();
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Der Patient konnte nicht gespeichert werden.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onFormSubmit}>
      {error ? <p className="banner error">{error}</p> : null}
      <fieldset className="plain-fields" disabled={readOnly}>
        <div className="form-grid flat sized">
          <label className="field-medium">
            Anrede
            <input
              name="salutation"
              maxLength={40}
              value={value.salutation}
              onChange={(event) => setField('salutation', event.target.value)}
            />
          </label>
          <label className="field-medium">
            Geschlecht
            <select
              name="gender"
              required
              value={value.gender}
              onChange={(event) => setField('gender', event.target.value)}
            >
              <option value="">Bitte wählen</option>
              {PATIENT_GENDERS.map((item) => (
                <option key={item.key} value={item.key}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field-long">
            Name
            <input
              name="name"
              required
              maxLength={200}
              autoComplete="name"
              value={value.name}
              onChange={(event) => setField('name', event.target.value)}
            />
          </label>
          <label className="field-long">
            Straße
            <input
              name="street"
              required
              maxLength={200}
              autoComplete="address-line1"
              value={value.street}
              onChange={(event) => setField('street', event.target.value)}
            />
          </label>
          <label className="field-short">
            Hausnummer
            <input
              name="houseNumber"
              required
              maxLength={20}
              value={value.houseNumber}
              onChange={(event) => setField('houseNumber', event.target.value)}
            />
          </label>
          <label className="field-short">
            PLZ
            <input
              name="postalCode"
              required
              maxLength={20}
              autoComplete="postal-code"
              value={value.postalCode}
              onChange={(event) => setField('postalCode', event.target.value)}
            />
          </label>
          <label className="field-long">
            Ort
            <input
              name="city"
              required
              maxLength={120}
              autoComplete="address-level2"
              value={value.city}
              onChange={(event) => setField('city', event.target.value)}
            />
          </label>
          <label className="field-long">
            E-Mail
            <input
              name="email"
              type="email"
              required
              maxLength={255}
              autoComplete="email"
              value={value.email}
              onChange={(event) => setField('email', event.target.value)}
            />
          </label>
          <label className="field-medium">
            Telefon
            <input
              name="phone"
              type="tel"
              maxLength={60}
              autoComplete="tel"
              value={value.phone}
              onChange={(event) => setField('phone', event.target.value)}
            />
          </label>
          <label className="field-medium">
            Geburtsdatum
            <input
              name="birthDate"
              type="date"
              required
              value={value.birthDate}
              onChange={(event) => setField('birthDate', event.target.value)}
            />
          </label>
          <label className="field-full">
            Notizen
            <textarea
              name="notes"
              maxLength={4000}
              rows={4}
              value={value.notes}
              onChange={(event) => setField('notes', event.target.value)}
            />
          </label>
        </div>
      </fieldset>
      {readOnly ? null : (
        <div className="form-actions">
          <button type="submit" className="button" disabled={saving}>
            {saving ? 'Speichert …' : submitLabel}
          </button>
        </div>
      )}
    </form>
  );
}
