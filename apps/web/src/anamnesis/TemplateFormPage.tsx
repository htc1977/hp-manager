import { useEffect, useState } from 'react';
import type {
  AnamnesisTemplateDetail,
  AnamnesisTemplateRecord,
  AnamnesisTemplateWrite,
} from '@hp/shared';
import { useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { useReleaseUnsaved } from '../components/unsaved-changes';
import { formatGermanTimestamp } from '../patients/format';
import { TemplateActiveSwitch } from './TemplateActiveSwitch';
import { TemplateForm } from './TemplateForm';
import { anamnesisAuditLines } from './format';
import { CREATE_LABELS } from '../components/labels';
import { AuditPanel, PageHead, Panel, useCancelTo } from '../components/page-layout';

export function TemplateFormPage() {
  const { templateId } = useParams();
  const navigate = useNavigate();
  const cancel = useCancelTo('/administration/anamnese-vorlagen');
  const release = useReleaseUnsaved();
  const isNew = templateId === undefined;
  const [template, setTemplate] = useState<AnamnesisTemplateDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!isNew);
  const [formKey, setFormKey] = useState(0);
  const [auditKey, setAuditKey] = useState(0);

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
  }, [isNew, templateId, formKey, auditKey]);

  async function onCreate(value: AnamnesisTemplateWrite) {
    const created = await api<AnamnesisTemplateRecord>('/api/admin/anamnesis-templates', {
      method: 'POST',
      body: JSON.stringify(value),
    });
    release();
    toast.success('Vorlage angelegt.');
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
      <PageHead
        title={isNew ? CREATE_LABELS.template : (template?.name ?? 'Vorlage')}
        back="/administration/anamnese-vorlagen"
        crumbs={[{ label: 'Anamnese-Vorlagen', to: '/administration/anamnese-vorlagen' }]}
        actions={
          template ? (
            <TemplateActiveSwitch
              id={template.id}
              name={template.name}
              active={template.active}
              // Nur das Protokoll neu laden, damit Eingaben im Formular erhalten bleiben.
              onChanged={() => setAuditKey((current) => current + 1)}
              onError={setError}
            />
          ) : null
        }
      />
      {error ? <p className="banner error">{error}</p> : null}
      {loading && !template ? <p className="muted">Vorlage wird geladen …</p> : null}
      {isNew ? (
        <Panel title="Vorlage">
          <TemplateForm onSubmit={onCreate} onCancel={cancel} />
        </Panel>
      ) : null}
      {template ? (
        <div className="sections">
          <Panel title="Vorlage">
            <TemplateForm key={formKey} initial={template} onSubmit={onUpdate} />
          </Panel>
          <AuditPanel empty={template.audit.length === 0}>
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
          </AuditPanel>
        </div>
      ) : null}
    </section>
  );
}
