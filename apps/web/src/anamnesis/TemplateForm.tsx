import { useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import {
  ANAMNESIS_FIELD_TYPES,
  ANAMNESIS_LABEL_MAX,
  ANAMNESIS_NAME_MAX,
  ANAMNESIS_OPTION_MAX,
  type AnamnesisField,
  type AnamnesisFieldType,
  type AnamnesisTemplateWrite,
} from '@hp/shared';
import { ArrowDown, ArrowUp, ChevronRight, Trash2 } from 'lucide-react';
import { ApiError } from '../api';
import { useConfirm } from '../components/confirm-dialog';
import { IconAction } from '../components/icon-action';
import { FieldLabel, ValidatedForm } from '../components/validated-form';

import {
  fieldSummary,
  hasOptions,
  incompleteFields,
  labelError,
  optionsError,
  optionsOf,
  type DraftField,
} from './view';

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
  // Gespeicherte Felder starten eingeklappt, ein neues Feld aufgeklappt.
  const [open, setOpen] = useState<ReadonlySet<string>>(
    () => new Set(initial ? [] : fields.map((field) => field.key)),
  );
  const confirm = useConfirm();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function setExpanded(keys: string[], expanded: boolean) {
    setOpen((current) => {
      const next = new Set(current);
      for (const key of keys) {
        if (expanded) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  }

  function add() {
    const field = blankField(fields);
    setFields((current) => [...current, field]);
    setExpanded([field.key], true);
  }

  /** Eingeklappte Angaben prüft das Formular nicht. Fehlerhafte Felder klappen vorher auf. */
  function revealIncomplete() {
    const keys = incompleteFields(fields).filter((key) => !open.has(key));
    if (keys.length > 0) flushSync(() => setExpanded(keys, true));
  }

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
    const key = fields[index]?.key;
    if (key) setExpanded([key], false);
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
        options: optionsOf(field),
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
    <ValidatedForm className="stack" onSubmitCapture={revealIncomplete} onSubmit={onFormSubmit}>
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
      <div className="panel-head">
        <h2>Felder</h2>
        {fields.length > 1 ? (
          <div className="head-actions">
            <button
              type="button"
              className="button ghost"
              disabled={fields.every((field) => open.has(field.key))}
              onClick={() => setOpen(new Set(fields.map((field) => field.key)))}
            >
              Alle ausklappen
            </button>
            <button
              type="button"
              className="button ghost"
              disabled={!fields.some((field) => open.has(field.key))}
              onClick={() => setOpen(new Set())}
            >
              Alle einklappen
            </button>
          </div>
        ) : null}
      </div>
      <div className="field-stack">
        {fields.map((field, index) => {
          const expanded = open.has(field.key);
          const bodyId = `anamnesis-field-${field.key}`;
          const number = `Feld ${index + 1}`;
          return (
            <article key={field.key} className="field-card collapsible">
              <div className="field-card-head">
                <button
                  type="button"
                  className="field-card-toggle"
                  aria-expanded={expanded}
                  aria-controls={bodyId}
                  onClick={() => setExpanded([field.key], !expanded)}
                >
                  <ChevronRight aria-hidden className="size-4" />
                  <span>
                    <strong>
                      {index + 1}. {field.label.trim() || 'Neues Feld'}
                    </strong>
                    <span className="field-help">{fieldSummary(field)}</span>
                  </span>
                </button>
                <span className="field-card-actions">
                  <IconAction
                    label={`${number} nach oben verschieben`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp aria-hidden className="size-4" />
                    <span>Nach oben</span>
                  </IconAction>
                  <IconAction
                    label={`${number} nach unten verschieben`}
                    disabled={index === fields.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown aria-hidden className="size-4" />
                    <span>Nach unten</span>
                  </IconAction>
                  <IconAction
                    danger
                    label={`${number} entfernen`}
                    onClick={() => void remove(index)}
                  >
                    <Trash2 aria-hidden className="size-4" />
                    <span>Entfernen</span>
                  </IconAction>
                </span>
              </div>
              <div id={bodyId} className="field-card-body" hidden={!expanded}>
                <div className="form-grid flat sized">
                  <label className="field-long">
                    <FieldLabel>Beschriftung</FieldLabel>
                    <input
                      value={field.label}
                      maxLength={ANAMNESIS_LABEL_MAX}
                      data-error={labelError(fields, index)}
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
                  {hasOptions(field.type) ? (
                    <label className="field-full">
                      <FieldLabel>Möglichkeiten, eine je Zeile</FieldLabel>
                      <textarea
                        rows={4}
                        required
                        maxLength={ANAMNESIS_OPTION_MAX * 30}
                        data-error={optionsError(field)}
                        value={field.optionsText}
                        onChange={(event) => update(index, { optionsText: event.target.value })}
                      />
                    </label>
                  ) : null}
                </div>
              </div>
            </article>
          );
        })}
      </div>
      <div className="sticky-actions stack">
        {error ? (
          <p className="banner error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="form-actions">
          <button type="button" className="button ghost" onClick={add}>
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
