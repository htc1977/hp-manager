import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  MAIL_BODY_MAX,
  MAIL_PLACEHOLDER_LABELS,
  MAIL_SUBJECT_MAX,
  mailTemplateDefinition,
  mailTemplateError,
  mailTemplateErrors,
  sameMailTemplate,
  type MailTemplateDefinition,
  type MailTemplateDetail,
  type MailTemplatePreview,
  type MailTemplateWrite,
} from '@hp/shared';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { BackButton } from '../components/back-button';
import { useConfirm } from '../components/confirm-dialog';
import { useFormGuard } from '../components/unsaved-changes';
import { FieldLabel, ValidatedForm } from '../components/validated-form';
import { formatGermanTimestamp } from '../patients/format';
import { inertPreview, mailTemplateAuditLines, mailTemplateState } from './mail-template';

const LIST = '/administration/vorlagen';

export function MailTemplatePage() {
  const { kind = '' } = useParams();
  const definition = mailTemplateDefinition(kind);
  const [template, setTemplate] = useState<MailTemplateDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setTemplate(null);
    setError(null);
    api<MailTemplateDetail>(`/api/admin/mail-templates/${encodeURIComponent(kind)}`, {
      signal: controller.signal,
    })
      .then(setTemplate)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Die E-Mail-Vorlage ist nicht erreichbar.',
        );
      });
    return () => controller.abort();
  }, [kind]);

  const state = template ? mailTemplateState(template.customized) : null;

  return (
    <section className="page">
      <header className="page-head">
        <div className="page-title">
          <BackButton fallback={LIST} />
          <div>
            <p className="crumb">
              <Link to={LIST}>Vorlagen</Link>
            </p>
            <h1>{definition?.label ?? 'E-Mail-Vorlage'}</h1>
            {state ? (
              <p className="muted">
                E-Mail-Vorlage <span className={state.className}>{state.label}</span>
              </p>
            ) : null}
          </div>
        </div>
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {!template && !error ? <p className="muted">Vorlage wird geladen …</p> : null}
      {template && definition ? (
        <div className="sections">
          <MailTemplateForm
            key={template.kind}
            definition={definition}
            template={template}
            onSaved={setTemplate}
          />
          <section className="panel stack">
            <h2>Änderungen</h2>
            {template.audit.length === 0 ? (
              <p className="muted">Noch keine Änderungen.</p>
            ) : (
              <ul className="audit">
                {template.audit.map((event) => (
                  <li key={event.id}>
                    <p>
                      <strong>{event.actor}</strong>
                      <span className="muted"> · {formatGermanTimestamp(event.at)}</span>
                    </p>
                    {mailTemplateAuditLines(event).map((line) => (
                      <p key={line}>{line}</p>
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : null}
    </section>
  );
}

function MailTemplateForm({
  definition,
  template,
  onSaved,
}: {
  definition: MailTemplateDefinition;
  template: MailTemplateDetail;
  onSaved: (next: MailTemplateDetail) => void;
}) {
  const confirm = useConfirm();
  const [draft, setDraft] = useState<MailTemplateWrite>(template.content);
  const guard = useFormGuard(draft, setDraft);
  const [busy, setBusy] = useState<'save' | 'reset' | 'preview' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<MailTemplatePreview | null>(null);
  const path = `/api/admin/mail-templates/${template.kind}`;
  const errors = mailTemplateErrors(definition, draft);
  const set = (patch: Partial<MailTemplateWrite>) => {
    setError(null);
    setDraft((current) => ({ ...current, ...patch }));
  };

  async function run(kind: 'save' | 'reset' | 'preview', work: () => Promise<void>) {
    setBusy(kind);
    setError(null);
    try {
      await work();
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : kind === 'preview'
            ? 'Die Vorschau ist nicht erreichbar.'
            : 'Die Vorlage konnte nicht gespeichert werden.',
      );
    } finally {
      setBusy(null);
    }
  }

  function adopt(next: MailTemplateDetail, message: string) {
    setDraft(next.content);
    guard.markSaved(next.content);
    onSaved(next);
    toast.success(message);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    return run('save', async () => {
      const next = await api<MailTemplateDetail>(path, {
        method: 'PUT',
        body: JSON.stringify(draft),
      });
      adopt(next, 'E-Mail-Vorlage gespeichert.');
    });
  }

  function showPreview() {
    const invalid = mailTemplateError(definition, draft);
    if (invalid) {
      setError(invalid);
      return;
    }
    void run('preview', async () => {
      setPreview(
        await api<MailTemplatePreview>(`${path}/preview`, {
          method: 'POST',
          body: JSON.stringify(draft),
        }),
      );
    });
  }

  async function reset() {
    const accepted = await confirm({
      title: 'Auf Standard zurücksetzen?',
      description: `„${definition.label}“ verwendet wieder den Standardtext. Eigene Änderungen gehen verloren.`,
      confirmLabel: 'Zurücksetzen',
      danger: true,
    });
    if (!accepted) return;
    await run('reset', async () => {
      const next = template.customized
        ? await api<MailTemplateDetail>(path, { method: 'DELETE' })
        : template;
      adopt(next, 'Standardtext wiederhergestellt.');
    });
  }

  return (
    <ValidatedForm className="panel stack" onSubmit={onSubmit}>
      <h2>Inhalt</h2>
      <p className="muted">
        Reiner Text. Eine Leerzeile beginnt einen neuen Absatz.{' '}
        {definition.fixed ? `${definition.fixed} setzt das Layout immer automatisch ein. ` : ''}
        Kopf, Gruß und Fußzeile kommen ebenfalls aus dem Layout.
      </p>
      {error ? (
        <p className="banner error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="form-grid flat sized">
        <label className="field-full">
          <FieldLabel>Betreff</FieldLabel>
          <input
            required
            maxLength={MAIL_SUBJECT_MAX}
            value={draft.subject}
            data-error={errors.subject}
            onChange={(event) => set({ subject: event.target.value })}
          />
        </label>
        <label className="field-full">
          <FieldLabel>{definition.block ? `Text vor ${definition.block}` : 'Text'}</FieldLabel>
          <textarea
            required
            rows={9}
            maxLength={MAIL_BODY_MAX}
            value={draft.body}
            data-error={errors.body}
            onChange={(event) => set({ body: event.target.value })}
          />
        </label>
        {definition.block ? (
          <label className="field-full">
            <FieldLabel>Text nach {definition.block} (optional)</FieldLabel>
            <textarea
              rows={4}
              maxLength={MAIL_BODY_MAX}
              value={draft.closing}
              data-error={errors.closing}
              onChange={(event) => set({ closing: event.target.value })}
            />
          </label>
        ) : null}
      </div>
      <div className="stack">
        <strong>Verfügbare Platzhalter</strong>
        <dl className="facts columns">
          {definition.placeholders.map((key) => (
            <div key={key}>
              <dt>{MAIL_PLACEHOLDER_LABELS[key]}</dt>
              <dd>
                <code>{`{{${key}}}`}</code>
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="form-actions">
        <button
          type="button"
          className="button danger-ghost"
          disabled={
            busy !== null || (!template.customized && sameMailTemplate(draft, definition.defaults))
          }
          onClick={() => void reset()}
        >
          Auf Standard zurücksetzen
        </button>
        <button
          type="button"
          className="button ghost"
          disabled={busy !== null}
          onClick={showPreview}
        >
          {busy === 'preview' ? 'Vorschau wird geladen …' : 'Vorschau'}
        </button>
        <button type="submit" className="button" disabled={busy !== null}>
          {busy === 'save' ? 'Speichert …' : 'Speichern'}
        </button>
      </div>
      {preview ? <PreviewDialog preview={preview} onClose={() => setPreview(null)} /> : null}
    </ValidatedForm>
  );
}

function PreviewDialog({
  preview,
  onClose,
}: {
  preview: MailTemplatePreview;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [plain, setPlain] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const close = () => dialogRef.current?.close();

  return createPortal(
    <dialog
      ref={dialogRef}
      className="modal modal-preview mail-preview"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <header className="modal-head">
        <h2 id={titleId}>Vorschau mit Beispieldaten</h2>
        <button type="button" className="icon-button" aria-label="Schließen" onClick={close}>
          ×
        </button>
      </header>
      <div className="modal-preview-body stack">
        <p>
          Betreff:
          <strong>{preview.subject}</strong>
        </p>
        <div className="segmented" role="group" aria-label="Darstellung">
          <button
            type="button"
            aria-pressed={!plain}
            className={plain ? undefined : 'is-selected'}
            onClick={() => setPlain(false)}
          >
            HTML
          </button>
          <button
            type="button"
            aria-pressed={plain}
            className={plain ? 'is-selected' : undefined}
            onClick={() => setPlain(true)}
          >
            Nur Text
          </button>
        </div>
        {plain ? (
          <pre className="protocol mail-preview-text">{preview.text}</pre>
        ) : (
          <iframe
            className="document-frame"
            title="Vorschau der E-Mail"
            sandbox=""
            srcDoc={inertPreview(preview.html)}
          />
        )}
      </div>
      <div className="form-actions">
        <button type="button" className="button ghost" onClick={close}>
          Zurück zum Formular
        </button>
      </div>
    </dialog>,
    document.body,
  );
}
