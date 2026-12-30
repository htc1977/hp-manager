import { useEffect, useState } from 'react';
import type {
  DocumentTemplateCreate,
  DocumentTemplateDetail,
  DocumentTemplateRecord,
} from '@hp/shared';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { useReleaseUnsaved } from '../components/unsaved-changes';
import { BackButton } from '../components/back-button';
import { formatGermanTimestamp } from '../patients/format';
import { templateAuditLines } from './audit';
import { TemplateActiveSwitch } from './TemplateActiveSwitch';
import { TemplateForm } from './TemplateForm';

export function DocumentTemplateFormPage() {
  const { templateId } = useParams();
  const navigate = useNavigate();
  const release = useReleaseUnsaved();
  const isNew = templateId === undefined;
  const [template, setTemplate] = useState<DocumentTemplateDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!isNew);
  const [formKey, setFormKey] = useState(0);
  const [auditKey, setAuditKey] = useState(0);

  useEffect(() => {
    if (isNew) return;
    const controller = new AbortController();
    setLoading(true);
    api<DocumentTemplateDetail>(`/api/admin/document-templates/${templateId}`, {
      signal: controller.signal,
    })
      .then(setTemplate)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setTemplate(null);
        setError(caught instanceof ApiError ? caught.message : 'Die Vorlage ist nicht erreichbar.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [isNew, templateId, formKey, auditKey]);

  async function onCreate(value: DocumentTemplateCreate) {
    const created = await api<DocumentTemplateRecord>('/api/admin/document-templates', {
      method: 'POST',
      body: JSON.stringify(value),
    });
    release();
    toast.success('Vorlage angelegt.');
    navigate(`/administration/vorlagen/${created.id}`, { replace: true });
  }

  async function onUpdate(value: DocumentTemplateCreate) {
    const saved = await api<DocumentTemplateRecord>(`/api/admin/document-templates/${templateId}`, {
      method: 'PATCH',
      body: JSON.stringify({ name: value.name, body: value.body }),
    });
    setTemplate((current) =>
      current
        ? {
            ...current,
            name: saved.name,
            body: saved.body,
            bodyMarkdown: saved.bodyMarkdown,
            kind: saved.kind,
            active: saved.active,
          }
        : current,
    );
    setFormKey((current) => current + 1);
    toast.success('Vorlage gespeichert.');
  }

  return (
    <section className="page">
      <header className="page-head">
        <div className="page-title">
          <BackButton fallback="/administration/vorlagen" />
          <div>
            <p className="crumb">
              <Link to="/administration/vorlagen">Vorlagen</Link>
            </p>
            <h1>{isNew ? 'Vorlage anlegen' : (template?.name ?? 'Vorlage')}</h1>
          </div>
        </div>
        {template ? (
          <TemplateActiveSwitch
            id={template.id}
            name={template.name}
            active={template.active}
            // Nur das Protokoll neu laden, damit Eingaben im Formular erhalten bleiben.
            onChanged={() => setAuditKey((current) => current + 1)}
            onError={setError}
          />
        ) : null}
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {loading && !template ? <p className="muted">Vorlage wird geladen …</p> : null}
      {isNew ? (
        <div className="panel">
          <TemplateForm submitLabel="Anlegen" onSubmit={onCreate} />
        </div>
      ) : null}
      {template ? (
        <div className="panel">
          <TemplateForm
            key={formKey}
            initial={template}
            lockedKind
            submitLabel="Speichern"
            onSubmit={onUpdate}
          />
        </div>
      ) : null}
      {template ? (
        <>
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
                  {templateAuditLines(event).map((line, index) => (
                    <p key={`${event.id}-${index}`}>{line}</p>
                  ))}
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
    </section>
  );
}
