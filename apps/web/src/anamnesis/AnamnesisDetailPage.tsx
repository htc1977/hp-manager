import { useEffect, useState } from 'react';
import type { AnamnesisDetail } from '@hp/shared';
import { Navigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { formatGermanDate, formatGermanTimestamp } from '../patients/format';
import { AnamnesisAnswersView } from './AnamnesisAnswers';
import { AnamnesisForm } from './AnamnesisForm';
import { AnamnesisStatus } from './AnamnesisStatus';
import { AnamnesisVersions } from './AnamnesisVersions';
import { anamnesisAuditLines } from './format';
import { AuditPanel, PageHead, RecordPanel } from '../components/page-layout';
import { routeId, useRecordTrail } from '../patients/record-trail';

export function AnamnesisDetailPage() {
  const { id, anamnesisId } = useParams();
  const [anamnesis, setAnamnesis] = useState<AnamnesisDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const trail = useRecordTrail({
    patientId: routeId(id),
    patientName: anamnesis?.patientName,
    tab: 'anamnesen',
  });

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api<AnamnesisDetail>(`/api/anamneses/${anamnesisId}`, { signal: controller.signal })
      .then(setAnamnesis)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setAnamnesis(null);
        setError(
          caught instanceof ApiError ? caught.message : 'Die Anamnese ist nicht erreichbar.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [anamnesisId, reloadKey]);

  async function onSubmit(value: { date: string; answers: AnamnesisDetail['answers'] }) {
    await api(`/api/anamneses/${anamnesisId}`, {
      method: 'PATCH',
      body: JSON.stringify({ date: value.date, answers: value.answers }),
    });
    setEditing(false);
    toast.success('Anamnese gespeichert.');
    setReloadKey((current) => current + 1);
  }

  if (anamnesis && id && anamnesis.patientId !== Number(id)) {
    return <Navigate to={`/patienten/${anamnesis.patientId}/anamnesen/${anamnesis.id}`} replace />;
  }

  return (
    <section className="page">
      <PageHead
        title={anamnesis?.templateName ?? 'Anamnese'}
        back={trail.back}
        crumbs={trail.crumbs}
        subtitle={anamnesis ? formatGermanDate(anamnesis.date) : null}
      />
      {error ? <p className="banner error">{error}</p> : null}
      {loading && !anamnesis ? <p>Anamnese wird geladen …</p> : null}
      {anamnesis ? (
        <div className="sections">
          {editing ? null : (
            <AnamnesisStatus key={anamnesis.id} anamnesis={anamnesis} onChanged={setAnamnesis} />
          )}
          <RecordPanel
            title="Antworten"
            editing={editing}
            onEdit={anamnesis.portal ? null : () => setEditing(true)}
            form={
              <AnamnesisForm
                locked={{ templateName: anamnesis.templateName, fields: anamnesis.fields }}
                initial={{
                  date: anamnesis.date,
                  templateId: anamnesis.templateId,
                  answers: anamnesis.answers,
                }}
                onSubmit={onSubmit}
                onCancel={() => setEditing(false)}
              />
            }
          >
            <AnamnesisAnswersView fields={anamnesis.fields} answers={anamnesis.answers} />
          </RecordPanel>
          {anamnesis.portal ? (
            <AnamnesisVersions key={anamnesis.versions.length} anamnesis={anamnesis} />
          ) : null}
          {editing ? null : (
            <AuditPanel empty={anamnesis.audit.length === 0}>
              {anamnesis.audit.map((event) => (
                <li key={event.id}>
                  <p>
                    <strong>{event.actor}</strong>
                    <span className="muted"> · {formatGermanTimestamp(event.at)}</span>
                  </p>
                  {anamnesisAuditLines(event, anamnesis.fields).map((line, index) => (
                    <p key={`${event.id}-${index}`}>{line}</p>
                  ))}
                </li>
              ))}
            </AuditPanel>
          )}
        </div>
      ) : null}
    </section>
  );
}
