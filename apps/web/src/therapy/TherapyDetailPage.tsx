import { useEffect, useState } from 'react';
import type { TherapyPlanDetail, TherapyPlanWrite } from '@hp/shared';
import { Navigate, useParams } from 'react-router';
import { ApiError, api } from '../api';
import { toast } from 'sonner';
import { formatGermanDate, formatGermanTimestamp } from '../patients/format';
import { SessionMarkdown } from '../sessions/SessionMarkdown';
import { TherapyForm } from './TherapyForm';
import { therapyAuditLines } from './format';
import { AuditPanel, PageHead, RecordPanel } from '../components/page-layout';
import { routeId, useRecordTrail } from '../patients/record-trail';

export function TherapyDetailPage() {
  const { id, planId } = useParams();
  const [plan, setPlan] = useState<TherapyPlanDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const trail = useRecordTrail({
    patientId: routeId(id),
    patientName: plan?.patientName,
    tab: 'therapieplaene',
  });

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api<TherapyPlanDetail>(`/api/therapy-plans/${planId}`, { signal: controller.signal })
      .then(setPlan)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setPlan(null);
        setError(
          caught instanceof ApiError ? caught.message : 'Der Therapieplan ist nicht erreichbar.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [planId, reloadKey]);

  async function onSubmit(value: TherapyPlanWrite) {
    await api(`/api/therapy-plans/${planId}`, {
      method: 'PATCH',
      body: JSON.stringify(value),
    });
    toast.success('Therapieplan gespeichert.');
    setEditing(false);
    setReloadKey((current) => current + 1);
  }

  if (plan && id && plan.patientId !== Number(id)) {
    return <Navigate to={`/patienten/${plan.patientId}/therapieplaene/${plan.id}`} replace />;
  }

  return (
    <section className="page">
      <PageHead
        title={plan?.title ?? 'Therapieplan'}
        back={trail.back}
        crumbs={trail.crumbs}
        subtitle={plan ? formatGermanDate(plan.date) : null}
      />
      {error ? <p className="banner error">{error}</p> : null}
      {loading && !plan ? <p>Therapieplan wird geladen …</p> : null}
      {plan ? (
        <div className="sections">
          <RecordPanel
            title="Therapieplan"
            editing={editing}
            onEdit={() => setEditing(true)}
            form={
              <TherapyForm initial={plan} onSubmit={onSubmit} onCancel={() => setEditing(false)} />
            }
          >
            <SessionMarkdown content={plan.content} keepBreaks />
          </RecordPanel>
          {editing ? null : (
            <AuditPanel empty={plan.audit.length === 0}>
              {plan.audit.map((event) => (
                <li key={event.id}>
                  <p>
                    <strong>{event.actor}</strong>
                    <span className="muted"> · {formatGermanTimestamp(event.at)}</span>
                  </p>
                  {therapyAuditLines(event).map((line, index) => (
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
