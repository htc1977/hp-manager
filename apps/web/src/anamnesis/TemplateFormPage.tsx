import { useEffect, useState } from 'react';
import type {
  AnamnesisTemplateDetail,
  AnamnesisTemplateRecord,
  AnamnesisTemplateWrite,
} from '@hp/shared';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { BackButton } from '../components/back-button';
import { formatGermanTimestamp } from '../patients/format';
import { TemplateActiveSwitch } from './TemplateActiveSwitch';
import { TemplateForm } from './TemplateForm';
import { anamnesisAuditLines } from './format';

export function TemplateFormPage() {
  const { templateId } = useParams();
  const navigate = useNavigate();
  const isNew = templateId === undefined;
  const [template, setTemplate] = useState<AnamnesisTemplateDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!isNew);
  const [formKey, setFormKey] = useState(0);

  useEffect(() => {
    if (isNew) return;
    const controller = new AbortController();
    setLoading(true);
    api<AnamnesisTemplateDetail>(`/api/admin/anamnesis-templates/${templateId}`, {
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
  }, [isNew, templateId, formKey]);

  async function onCreate(value: AnamnesisTemplateWrite) {
    const created = await api<AnamnesisTemplateRecord>('/api/admin/anamnesis-templates', {
      method: 'POST',
      body: JSON.stringify(value),
    });
    navigate(`/administration/anamnese-vorlagen/${created.id}`, { replace: true });
  }

  async function onUpdate(value: AnamnesisTemplateWrite) {
    const saved = await api<AnamnesisTemplateRecord>(
      `/api/admin/anamnesis-templates/${templateId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(value),
      },
    );
    // Das neu aufgebaute Formular braucht sofort den gespeicherten Stand.
    setTemplate((current) => (current ? { ...current, ...saved } : current));
    setFormKey((current) => current + 1);
    toast.success('Vorlage gespeichert.');
  }

  return (
    <section className="page">
      <header className="page-head">
        <div className="page-title">
          <BackButton fallback="/administration/anamnese-vorlagen" />
          <div>
            <p className="crumb">
              <Link to="/administration/anamnese-vorlagen">Anamnese-Vorlagen</Link>
            </p>
            <h1>{isNew ? 'Vorlage anlegen' : (template?.name ?? 'Vorlage')}</h1>
          </div>
        </div>
        {template ? (
          <TemplateActiveSwitch
            id={template.id}
            name={template.name}
            active={template.active}
            onChanged={() => setFormKey((current) => current + 1)}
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
                  {anamnesisAuditLines(event).map((line, index) => (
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
