import { useEffect, useState } from 'react';
import type { TherapyPlanDetail, TherapyPlanWrite } from '@hp/shared';
import { Link, Navigate, useParams } from 'react-router';
import { ApiError, api } from '../api';
import { toast } from 'sonner';
import { BackButton } from '../components/back-button';
import { patientTabPath } from '../patients/tabs';
import { formatGermanDate, formatGermanTimestamp } from '../patients/format';
import { SessionMarkdown } from '../sessions/SessionMarkdown';
import { TherapyForm } from './TherapyForm';
import { therapyAuditLines } from './format';

export function TherapyDetailPage() {
  const { id, planId } = useParams();
  const [plan, setPlan] = useState<TherapyPlanDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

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
      <header className="page-head">
        <div className="page-title">
          <BackButton
            fallback={plan ? patientTabPath(plan.patientId, 'therapieplaene') : '/patienten'}
          />
          <div>
            <p className="crumb">
              <Link to="/patienten">Patienten</Link>
              {plan ? (
                <>
                  {' / '}
                  <Link to={patientTabPath(plan.patientId, 'therapieplaene')}>
                    {plan.patientName}
                  </Link>
                </>
              ) : null}
            </p>
            <h1>{plan?.title ?? 'Therapieplan'}</h1>
            {plan ? <p className="muted">{formatGermanDate(plan.date)}</p> : null}
          </div>
        </div>
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {loading && !plan ? <p>Therapieplan wird geladen …</p> : null}
      {plan && editing ? (
        <div className="panel">
          <TherapyForm
            initial={plan}
            submitLabel="Speichern"
            onSubmit={onSubmit}
            onCancel={() => setEditing(false)}
          />
        </div>
      ) : null}
      {plan && !editing ? (
        <>
          <SessionMarkdown content={plan.content} keepBreaks />
          <div className="form-actions">
            <button type="button" className="button" onClick={() => setEditing(true)}>
              Bearbeiten
            </button>
          </div>
          <h2>Änderungen</h2>
          {plan.audit.length === 0 ? (
            <p className="muted">Noch keine Änderungen.</p>
          ) : (
            <ul className="audit">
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
            </ul>
          )}
        </>
      ) : null}
    </section>
  );
}
