import { useState, type FormEvent } from 'react';
import { PATIENT_GENDERS, todayInBerlin, type PatientWrite } from '@hp/shared';
import { ApiError } from '../api';
import { useFormGuard } from '../components/unsaved-changes';
import { FieldLabel, ValidatedForm } from '../components/validated-form';
import { emailError, pastDateError } from '../components/validation';
import { CUSTOM_SALUTATION, SALUTATIONS, salutationChoice } from './salutation';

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
  const [custom, setCustom] = useState(false);
  const choice = salutationChoice(value.salutation, custom);
  const guard = useFormGuard(value, (saved) => {
    setValue(saved);
    setCustom(false);
  });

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
    <ValidatedForm onSubmit={onFormSubmit}>
      {error ? <p className="banner error">{error}</p> : null}
      <fieldset className="plain-fields" disabled={readOnly}>
        <div className="form-grid flat sized form-rows narrow">
          <div className="form-row">
            <label className="field-medium">
              <FieldLabel>Anrede</FieldLabel>
              <select
                name="salutationChoice"
                value={choice}
                onChange={(event) => {
                  const next = event.target.value;
                  setCustom(next === CUSTOM_SALUTATION);
                  setField('salutation', next === CUSTOM_SALUTATION ? '' : next);
                }}
              >
                <option value="">Keine Angabe</option>
                {SALUTATIONS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
                <option value={CUSTOM_SALUTATION}>Andere Anrede …</option>
              </select>
            </label>
            {choice === CUSTOM_SALUTATION ? (
              <label className="field-medium">
                <FieldLabel>Eigene Anrede</FieldLabel>
                <input
                  name="salutation"
                  maxLength={40}
                  autoFocus={custom && value.salutation === ''}
                  value={value.salutation}
                  onChange={(event) => {
                    setCustom(true);
                    setField('salutation', event.target.value);
                  }}
                />
              </label>
            ) : null}
            <label className="field-medium">
              <FieldLabel>Geschlecht</FieldLabel>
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
          </div>
          <div className="form-row">
            <label className="field-grow">
              <FieldLabel>Name</FieldLabel>
              <input
                name="name"
                required
                maxLength={200}
                autoComplete="name"
                value={value.name}
                onChange={(event) => setField('name', event.target.value)}
              />
            </label>
            <label className="field-medium">
              <FieldLabel>Geburtsdatum</FieldLabel>
              <input
                name="birthDate"
                type="date"
                min="1900-01-01"
                data-error={
                  pastDateError(value.birthDate, todayInBerlin(), 'Das Geburtsdatum') ?? undefined
                }
                required
                value={value.birthDate}
                onChange={(event) => setField('birthDate', event.target.value)}
              />
            </label>
          </div>
          <div className="form-row keep-row">
            <label className="field-grow">
              <FieldLabel>Straße</FieldLabel>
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
              <FieldLabel>Hausnummer</FieldLabel>
              <input
                name="houseNumber"
                required
                maxLength={20}
                value={value.houseNumber}
                onChange={(event) => setField('houseNumber', event.target.value)}
              />
            </label>
          </div>
          <div className="form-row keep-row">
            <label className="field-short">
              <FieldLabel>PLZ</FieldLabel>
              <input
                name="postalCode"
                required
                maxLength={20}
                autoComplete="postal-code"
                value={value.postalCode}
                onChange={(event) => setField('postalCode', event.target.value)}
              />
            </label>
            <label className="field-grow">
              <FieldLabel>Ort</FieldLabel>
              <input
                name="city"
                required
                maxLength={120}
                autoComplete="address-level2"
                value={value.city}
                onChange={(event) => setField('city', event.target.value)}
              />
            </label>
          </div>
          <div className="form-row">
            <label className="field-grow">
              <FieldLabel>E-Mail</FieldLabel>
              <input
                name="email"
                type="email"
                data-error={emailError(value.email) ?? undefined}
                required
                maxLength={255}
                autoComplete="email"
                value={value.email}
                onChange={(event) => setField('email', event.target.value)}
              />
            </label>
            <label className="field-medium">
              <FieldLabel>Telefon</FieldLabel>
              <input
                name="phone"
                type="tel"
                maxLength={60}
                autoComplete="tel"
                value={value.phone}
                onChange={(event) => setField('phone', event.target.value)}
              />
            </label>
          </div>
          <div className="form-row">
            <label className="field-full">
              <FieldLabel>Notizen</FieldLabel>
              <textarea
                name="notes"
                maxLength={4000}
                rows={4}
                value={value.notes}
                onChange={(event) => setField('notes', event.target.value)}
              />
            </label>
          </div>
        </div>
      </fieldset>
      {readOnly ? null : (
        <div className="form-actions">
          <button type="submit" className="button" disabled={saving}>
            {saving ? 'Speichert …' : submitLabel}
          </button>
        </div>
      )}
    </ValidatedForm>
  );
}
