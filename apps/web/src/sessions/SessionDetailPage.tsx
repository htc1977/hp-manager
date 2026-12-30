import { useEffect, useState } from 'react';
import type { SessionDetail, SessionWrite } from '@hp/shared';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { ApiError, api } from '../api';
import { toast } from 'sonner';
import { BackButton } from '../components/back-button';
import { patientTabPath } from '../patients/tabs';
import { useConfirm } from '../components/confirm-dialog';
import { formatGermanDate, formatGermanTimestamp } from '../patients/format';
import { SessionBillingSwitch } from './SessionBillingSwitch';
import { SessionForm } from './SessionForm';
import { SessionMarkdown } from './SessionMarkdown';
import { formatSessionTiming, sessionAuditLines } from './format';

export function SessionDetailPage() {
  const { id, sessionId } = useParams();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const [session, setSession] = useState<SessionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api<SessionDetail>(`/api/sessions/${sessionId}`, { signal: controller.signal })
      .then(setSession)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setSession(null);
        setError(caught instanceof ApiError ? caught.message : 'Die Sitzung ist nicht erreichbar.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [sessionId, reloadKey]);

  async function onSubmit(value: SessionWrite) {
    await api(`/api/sessions/${sessionId}`, {
      method: 'PATCH',
      body: JSON.stringify(value),
    });
    toast.success('Sitzung gespeichert.');
    setEditing(false);
    setReloadKey((current) => current + 1);
  }

  async function onDelete() {
    if (!session) return;
    const confirmed = await confirm({
      title: 'Sitzung löschen?',
      description: `Die Sitzung vom ${formatGermanDate(session.date)} wird entfernt. Das bleibt im Änderungsprotokoll.`,
      confirmLabel: 'Löschen',
      danger: true,
    });
    if (!confirmed) return;
    try {
      await api(`/api/sessions/${session.id}`, { method: 'DELETE' });
      navigate(patientTabPath(session.patientId, 'sitzungen'), { replace: true });
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'Die Sitzung wurde nicht gelöscht.');
    }
  }

  if (session && id && session.patientId !== Number(id)) {
    return <Navigate to={`/patienten/${session.patientId}/sitzungen/${session.id}`} replace />;
  }

  return (
    <section className="page">
      <header className="page-head">
        <div className="page-title">
          <BackButton
            fallback={session ? patientTabPath(session.patientId, 'sitzungen') : '/patienten'}
          />
          <div>
            <p className="crumb">
              <Link to="/patienten">Patienten</Link>
              {session ? (
                <>
                  {' / '}
                  <Link to={patientTabPath(session.patientId, 'sitzungen')}>
                    {session.patientName}
                  </Link>
                </>
              ) : null}
            </p>
            <h1>{session ? formatGermanDate(session.date) : 'Sitzung'}</h1>
            {session ? <p className="muted">{formatSessionTiming(session)}</p> : null}
          </div>
        </div>
        {session ? (
          <SessionBillingSwitch
            id={session.id}
            billed={session.billingStatus === 'billed'}
            onChanged={() => setReloadKey((current) => current + 1)}
            onError={setError}
          />
        ) : null}
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {loading && !session ? <p>Sitzung wird geladen …</p> : null}
      {session && editing ? (
        <div className="panel">
          <SessionForm
            initial={session}
            submitLabel="Speichern"
            onSubmit={onSubmit}
            onCancel={() => setEditing(false)}
          />
        </div>
      ) : null}
      {session && !editing ? (
        <>
          <SessionMarkdown content={session.content} keepBreaks />
          <div className="form-actions">
            <button type="button" className="button danger-ghost" onClick={() => void onDelete()}>
              Löschen
            </button>
            <button type="button" className="button" onClick={() => setEditing(true)}>
              Bearbeiten
            </button>
          </div>
          <h2>Änderungen</h2>
          {session.audit.length === 0 ? (
            <p className="muted">Noch keine Änderungen.</p>
          ) : (
            <ul className="audit">
              {session.audit.map((event) => (
                <li key={event.id}>
                  <p>
                    <strong>{event.actor}</strong>
                    <span className="muted"> · {formatGermanTimestamp(event.at)}</span>
                  </p>
                  {sessionAuditLines(event).map((line, index) => (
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
