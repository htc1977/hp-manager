import { useState, type FormEvent } from 'react';
import {
  DOCUMENT_TEMPLATE_BODY_MAX,
  DOCUMENT_TEMPLATE_KINDS,
  DOCUMENT_TEMPLATE_NAME_MAX,
  type DocumentTemplateCreate,
  type DocumentTemplateKind,
} from '@hp/shared';
import { ApiError } from '../api';
import { useFormGuard } from '../components/unsaved-changes';
import { FieldLabel, ValidatedForm } from '../components/validated-form';
import { MarkdownEditor } from '../editor/MarkdownEditor';
import { TEMPLATE_INSERTS } from './placeholders';
import { FormActions } from '../components/page-layout';

export function TemplateForm({
  initial,
  lockedKind,
  onCancel,
  onSubmit,
}: {
  initial?: { kind: DocumentTemplateKind; name: string; body: string; bodyMarkdown?: boolean };
  lockedKind?: boolean;
  onCancel?: () => void;
  onSubmit: (value: DocumentTemplateCreate) => Promise<void>;
}) {
  const [kind, setKind] = useState<DocumentTemplateKind>(initial?.kind ?? 'letter');
  const [name, setName] = useState(initial?.name ?? '');
  const [body, setBody] = useState(initial?.body ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editorKey, setEditorKey] = useState(0);
  const guard = useFormGuard({ kind, name, body }, (saved) => {
    setKind(saved.kind);
    setName(saved.name);
    setBody(saved.body);
    setEditorKey((key) => key + 1);
  });

  async function onFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSubmit({ kind, name: name.trim(), body: body.trim() });
      guard.markSaved();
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
    <ValidatedForm className="stack" onSubmit={onFormSubmit}>
      {error ? <p className="banner error">{error}</p> : null}
      <div className="form-grid flat even">
        <label>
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
        <label>
          <FieldLabel>Name</FieldLabel>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            maxLength={DOCUMENT_TEMPLATE_NAME_MAX}
          />
        </label>
        <MarkdownEditor
          key={editorKey}
          area="vorlagen"
          className="field-full"
          label="Text"
          initial={initial?.body}
          content={body}
          maxLength={DOCUMENT_TEMPLATE_BODY_MAX}
          acceptedProposal={initial?.bodyMarkdown === false ? initial.body : undefined}
          inserts={TEMPLATE_INSERTS}
          onChange={setBody}
        />
        <p className="field-help field-full">
          Über „Platzhalter“ in der Werkzeugleiste setzen Sie Angaben zu Patient, Praxis, Datum oder
          den Zusatztext ein.
        </p>
      </div>
      <FormActions
        mode={initial ? 'edit' : 'create'}
        saving={saving}
        dirty={guard.dirty}
        onCancel={onCancel ? () => void guard.cancel(onCancel) : undefined}
      />
    </ValidatedForm>
  );
}
