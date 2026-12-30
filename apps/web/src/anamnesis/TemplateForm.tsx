import { useState, type FormEvent } from 'react';
import {
  ANAMNESIS_FIELD_TYPES,
  ANAMNESIS_LABEL_MAX,
  ANAMNESIS_NAME_MAX,
  ANAMNESIS_OPTION_MAX,
  type AnamnesisField,
  type AnamnesisFieldType,
  type AnamnesisTemplateWrite,
} from '@hp/shared';
import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import { ApiError } from '../api';
import { useConfirm } from '../components/confirm-dialog';
import { IconAction } from '../components/icon-action';
import { FieldLabel, ValidatedForm } from '../components/validated-form';

type DraftField = {
  key: string;
  label: string;
  type: AnamnesisFieldType;
  required: boolean;
  optionsText: string;
};

export function TemplateForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: { name: string; fields: AnamnesisField[] };
  submitLabel: string;
  onSubmit: (value: AnamnesisTemplateWrite) => Promise<void>;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [fields, setFields] = useState<DraftField[]>(
    initial ? initial.fields.map(toDraft) : [blankField([])],
  );
  const confirm = useConfirm();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function update(index: number, patch: Partial<DraftField>) {
    setFields((current) =>
      current.map((field, at) => (at === index ? { ...field, ...patch } : field)),
    );
  }

  function move(index: number, direction: -1 | 1) {
    setFields((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      const [item] = next.splice(index, 1);
      if (!item) return current;
      next.splice(target, 0, item);
      return next;
    });
  }

  async function remove(index: number) {
    const accepted = await confirm({
      title: 'Feld entfernen?',
      description: 'Das Feld verschwindet aus dieser Vorlage.',
      confirmLabel: 'Entfernen',
      danger: true,
    });
    if (!accepted) return;
    setFields((current) => current.filter((_, at) => at !== index));
  }

  async function onFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const value: AnamnesisTemplateWrite = {
      name: name.trim(),
      fields: fields.map((field) => ({
        key: field.key,
        label: field.label.trim(),
        type: field.type,
        required: field.required,
        options:
          field.type === 'select' || field.type === 'multiselect'
            ? field.optionsText
                .split(/\r?\n/)
                .map((line) => line.trim())
                .filter((line) => line.length > 0)
            : [],
      })),
    };
    try {
      await onSubmit(value);
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Die Vorlage konnte nicht gespeichert werden.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <ValidatedForm onSubmit={onFormSubmit}>
      {error ? <p className="banner error">{error}</p> : null}
      <div className="form-grid flat sized">
        <label className="field-long">
          <FieldLabel>Name</FieldLabel>
          <input
            value={name}
            maxLength={ANAMNESIS_NAME_MAX}
            onChange={(event) => setName(event.target.value)}
            required
          />
        </label>
      </div>
      <div className="field-stack">
        {fields.map((field, index) => (
          <article key={field.key} className="field-card">
            <div className="field-card-head">
              <strong>Feld {index + 1}</strong>
              <span className="field-card-actions">
                <span>
                  <IconAction
                    label="Nach oben"
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ChevronUp className="size-4" />
                  </IconAction>
                  <IconAction
                    label="Nach unten"
                    disabled={index === fields.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ChevronDown className="size-4" />
                  </IconAction>
                </span>
                <IconAction danger label="Feld entfernen" onClick={() => void remove(index)}>
                  <Trash2 className="size-4" />
                </IconAction>
              </span>
            </div>
            <div className="form-grid flat sized">
              <label className="field-long">
                <FieldLabel>Beschriftung</FieldLabel>
                <input
                  value={field.label}
                  maxLength={ANAMNESIS_LABEL_MAX}
                  onChange={(event) => update(index, { label: event.target.value })}
                  required
                />
              </label>
              <label className="field-medium">
                <FieldLabel>Feldtyp</FieldLabel>
                <select
                  value={field.type}
                  onChange={(event) =>
                    update(index, { type: event.target.value as AnamnesisFieldType })
                  }
                >
                  {ANAMNESIS_FIELD_TYPES.map((type) => (
                    <option key={type.key} value={type.key}>
                      {type.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="checkline field-full">
                <input
                  type="checkbox"
                  checked={field.required}
                  onChange={(event) => update(index, { required: event.target.checked })}
                />
                Pflichtfeld
              </label>
              {field.type === 'select' || field.type === 'multiselect' ? (
                <label className="field-full">
                  <FieldLabel>Möglichkeiten, eine je Zeile</FieldLabel>
                  <textarea
                    rows={4}
                    required
                    maxLength={ANAMNESIS_OPTION_MAX * 30}
                    value={field.optionsText}
                    onChange={(event) => update(index, { optionsText: event.target.value })}
                  />
                </label>
              ) : null}
            </div>
          </article>
        ))}
      </div>
      <div className="form-actions">
        <button
          type="button"
          className="button ghost"
          onClick={() => setFields((current) => [...current, blankField(current)])}
        >
          Feld hinzufügen
        </button>
        {onCancel ? (
          <button type="button" className="button ghost" onClick={onCancel} disabled={saving}>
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

function toDraft(field: AnamnesisField): DraftField {
  return {
    key: field.key,
    label: field.label,
    type: field.type,
    required: field.required,
    optionsText: field.options.join('\n'),
  };
}

function blankField(fields: { key: string }[]): DraftField {
  return {
    key: nextKey(fields),
    label: '',
    type: 'text',
    required: false,
    optionsText: '',
  };
}

function nextKey(fields: { key: string }[]): string {
  const used = new Set(fields.map((field) => field.key));
  let number = 1;
  while (used.has(`f${number}`)) number += 1;
  return `f${number}`;
}
