import { useState, type FormEvent } from 'react';
import {
  ANAMNESIS_DATE_MAX,
  ANAMNESIS_DATE_MIN,
  ANAMNESIS_TEXT_MAX,
  todayInBerlin,
  type AnamnesisAnswers,
  type AnamnesisField,
  type AnamnesisTemplateOption,
} from '@hp/shared';
import { ApiError } from '../api';
import { FieldLabel, ValidatedForm, FieldProxy } from '../components/validated-form';
import { pastDateError } from '../components/validation';
import { FormActions } from '../components/page-layout';
import { useFormGuard } from '../components/unsaved-changes';
import { ACTION_LABELS } from '../components/labels';
import { comparableAnswers } from './view';

export function AnamnesisForm({
  templates,
  locked,
  initial,
  onSubmit,
  onCancel,
}: {
  templates?: AnamnesisTemplateOption[];
  locked?: { templateName: string; fields: AnamnesisField[] };
  initial?: { date?: string; templateId?: number; answers?: AnamnesisAnswers };
  onSubmit: (value: {
    templateId: number;
    date: string;
    answers: AnamnesisAnswers;
  }) => Promise<void>;
  onCancel: () => void;
}) {
  const [templateId, setTemplateId] = useState(
    locked ? (initial?.templateId ?? 0) : (initial?.templateId ?? 0),
  );
  const [date, setDate] = useState(initial?.date ?? todayInBerlin());
  const [answers, setAnswers] = useState<AnamnesisAnswers>(initial?.answers ?? {});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const fields = locked?.fields ?? templates?.find((item) => item.id === templateId)?.fields ?? [];
  const guard = useFormGuard(
    { templateId, date, answers: comparableAnswers(fields, answers) },
    (saved) => {
      setTemplateId(saved.templateId);
      setDate(saved.date);
      setAnswers(saved.answers);
    },
  );

  function setAnswer(key: string, value: string | string[]) {
    setAnswers((current) => ({ ...current, [key]: value }));
  }

  async function onFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!locked && templateId === 0) {
      setError('Die Vorlage fehlt.');
      return;
    }
    setSaving(true);
    setError(null);
    const payload: AnamnesisAnswers = {};
    for (const field of fields) {
      const value = answers[field.key];
      payload[field.key] =
        field.type === 'multiselect' ? (Array.isArray(value) ? value : []) : textOf(value);
    }
    try {
      await onSubmit({ templateId, date, answers: payload });
      guard.markSaved();
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Die Anamnese konnte nicht gespeichert werden.',
      );
    } finally {
      setSaving(false);
    }
  }

  if (!locked && templates && templates.length === 0) {
    return (
      <>
        <p className="muted">Es gibt keine aktive Anamnese-Vorlage.</p>
        <div className="form-actions">
          <button type="button" className="button ghost" onClick={onCancel}>
            {ACTION_LABELS.cancel}
          </button>
        </div>
      </>
    );
  }

  return (
    <ValidatedForm className="stack" onSubmit={onFormSubmit}>
      {error ? <p className="banner error">{error}</p> : null}
      <div className="form-grid flat">
        {locked ? (
          <p className="span-2">
            Vorlage: <strong>{locked.templateName}</strong>
          </p>
        ) : (
          <label className="span-2">
            <FieldLabel>Vorlage</FieldLabel>
            <select
              value={templateId === 0 ? '' : String(templateId)}
              required
              onChange={(event) => {
                setTemplateId(Number(event.target.value));
                setAnswers({});
              }}
            >
              <option value="">Bitte wählen</option>
              {(templates ?? []).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          <FieldLabel>Datum</FieldLabel>
          <input
            type="date"
            value={date}
            required
            min={ANAMNESIS_DATE_MIN}
            data-error={pastDateError(date, todayInBerlin(), 'Das Datum') ?? undefined}
            onChange={(event) => setDate(event.target.value)}
          />
        </label>
        <AnamnesisFieldInputs
          fields={fields}
          answers={answers}
          onChange={setAnswer}
          enforceRequired
        />
      </div>
      <FormActions
        mode={locked ? 'edit' : 'create'}
        saving={saving}
        dirty={guard.dirty}
        disabled={!locked && templateId === 0}
        onCancel={() => void guard.cancel(onCancel)}
      />
    </ValidatedForm>
  );
}

export function AnamnesisFieldInputs({
  fields,
  answers,
  onChange,
  enforceRequired = false,
}: {
  fields: AnamnesisField[];
  answers: AnamnesisAnswers;
  onChange: (key: string, value: string | string[]) => void;
  enforceRequired?: boolean;
}) {
  return fields.map((field) => (
    <FieldInput
      key={field.key}
      field={field}
      value={answers[field.key]}
      enforceRequired={enforceRequired}
      onChange={(value) => onChange(field.key, value)}
    />
  ));
}

function FieldInput({
  field,
  value,
  onChange,
  enforceRequired,
}: {
  field: AnamnesisField;
  value: string | string[] | undefined;
  onChange: (value: string | string[]) => void;
  enforceRequired: boolean;
}) {
  const required = enforceRequired && field.required;
  const caption = (
    <FieldLabel required={field.required && (!enforceRequired || field.type === 'multiselect')}>
      {field.label}
    </FieldLabel>
  );
  if (field.type === 'text') {
    return (
      <label className="span-2">
        {caption}
        <textarea
          rows={5}
          maxLength={ANAMNESIS_TEXT_MAX}
          required={required}
          value={textOf(value)}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
    );
  }
  if (field.type === 'date') {
    return (
      <label>
        {caption}
        <input
          type="date"
          min={ANAMNESIS_DATE_MIN}
          max={ANAMNESIS_DATE_MAX}
          required={required}
          value={textOf(value)}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
    );
  }
  if (field.type === 'select') {
    return (
      <label>
        {caption}
        <select
          required={required}
          value={textOf(value)}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">{field.required ? 'Bitte wählen' : 'keine Angabe'}</option>
          {field.options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </label>
    );
  }
  const selected = Array.isArray(value) ? value : [];
  return (
    <fieldset className="span-2 choice" data-field={required ? '' : undefined}>
      <legend>{caption}</legend>
      {required ? (
        <FieldProxy
          error={selected.length === 0 ? 'Bitte mindestens einen Eintrag auswählen.' : null}
        />
      ) : null}
      {field.options.map((option) => (
        <label key={option} className="checkline">
          <input
            type="checkbox"
            checked={selected.includes(option)}
            onChange={(event) => {
              const next = event.target.checked
                ? [...selected, option]
                : selected.filter((item) => item !== option);
              onChange(next);
            }}
          />
          {option}
        </label>
      ))}
    </fieldset>
  );
}

function textOf(value: string | string[] | undefined): string {
  return typeof value === 'string' ? value : '';
}
