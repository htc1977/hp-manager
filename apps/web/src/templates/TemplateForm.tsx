import { useState, type FormEvent } from 'react';
import {
  DOCUMENT_TEMPLATE_BODY_MAX,
  DOCUMENT_TEMPLATE_KINDS,
  DOCUMENT_TEMPLATE_NAME_MAX,
  DOCUMENT_TEMPLATE_PLACEHOLDERS,
  type DocumentTemplateCreate,
  type DocumentTemplateKind,
} from '@hp/shared';
import { ApiError } from '../api';
import { FieldLabel, ValidatedForm } from '../components/validated-form';

export function TemplateForm({
  initial,
  lockedKind,
  submitLabel,
  onSubmit,
}: {
  initial?: { kind: DocumentTemplateKind; name: string; body: string };
  lockedKind?: boolean;
  submitLabel: string;
  onSubmit: (value: DocumentTemplateCreate) => Promise<void>;
}) {
  const [kind, setKind] = useState<DocumentTemplateKind>(initial?.kind ?? 'letter');
  const [name, setName] = useState(initial?.name ?? '');
  const [body, setBody] = useState(initial?.body ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSubmit({ kind, name: name.trim(), body: body.trim() });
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
        <label className="field-medium">
          <FieldLabel>Art</FieldLabel>
          <select
            value={kind}
            disabled={lockedKind}
            onChange={(event) => setKind(event.target.value as DocumentTemplateKind)}
          >
            {DOCUMENT_TEMPLATE_KINDS.map((item) => (
              <option key={item.key} value={item.key}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field-long">
          <FieldLabel>Name</FieldLabel>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            maxLength={DOCUMENT_TEMPLATE_NAME_MAX}
          />
        </label>
        <label className="field-full">
          <FieldLabel>Text</FieldLabel>
          <textarea
            className="tall"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            required
            maxLength={DOCUMENT_TEMPLATE_BODY_MAX}
          />
        </label>
        <p className="field-help field-full">
          Platzhalter: {DOCUMENT_TEMPLATE_PLACEHOLDERS.join(', ')}
        </p>
        <div className="field-full form-actions">
          <button className="button" type="submit" disabled={saving}>
            {saving ? 'Wird gespeichert …' : submitLabel}
          </button>
        </div>
      </div>
    </ValidatedForm>
  );
}
