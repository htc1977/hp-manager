import { useEffect, useState } from 'react';
import { canIssueInvoices, type SessionDetail, type SessionWrite } from '@hp/shared';
import { Navigate, useNavigate, useParams } from 'react-router';
import { ApiError, api } from '../api';
import { toast } from 'sonner';
import { useAuth } from '../auth/auth-context';
import { DangerAction } from '../components/danger-action';
import { formatGermanDate, formatGermanTimestamp } from '../patients/format';
import { SessionBillingSwitch } from './SessionBillingSwitch';
import { SessionForm } from './SessionForm';
import { SessionMarkdown } from './SessionMarkdown';
import { formatSessionTiming, sessionAuditLines, sessionInvoicePath } from './format';
import { AuditPanel, PageHead, RecordPanel } from '../components/page-layout';
import { routeId, useRecordTrail } from '../patients/record-trail';
import { OriginLink as Link, OriginProvider } from '../components/origin';
import { CREATE_LABELS } from '../components/labels';

export function SessionDetailPage() {
  const { id, sessionId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [session, setSession] = useState<SessionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const trail = useRecordTrail({
    patientId: routeId(id),
    patientName: session?.patientName,
    tab: 'sitzungen',
  });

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
    try {
      await api(`/api/sessions/${session.id}`, { method: 'DELETE' });
      navigate(trail.back, { replace: true });
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'Die Sitzung wurde nicht gelöscht.');
    }
  }

  if (session && id && session.patientId !== Number(id)) {
    return <Navigate to={`/patienten/${session.patientId}/sitzungen/${session.id}`} replace />;
  }

  const invoicePath = session
    ? sessionInvoicePath(session, user ? canIssueInvoices(user.role) : false)
    : null;

  return (
    <OriginProvider origin={trail.origin}>
      <section className="page">
        <PageHead
          title={session ? formatGermanDate(session.date) : 'Sitzung'}
          back={trail.back}
          crumbs={trail.crumbs}
          subtitle={session ? formatSessionTiming(session) : null}
          actions={
            session ? (
              <SessionBillingSwitch
                id={session.id}
                billed={session.billingStatus === 'billed'}
                onChanged={() => setReloadKey((current) => current + 1)}
                onError={setError}
              />
            ) : null
          }
        >
          {session?.invoice ? (
            <p className="crumb">
              Rechnung{' '}
              <Link to={`/rechnungen/${session.invoice.id}`}>{session.invoice.number}</Link>
            </p>
          ) : null}
        </PageHead>
        {error ? <p className="banner error">{error}</p> : null}
        {loading && !session ? <p>Sitzung wird geladen …</p> : null}
        {session ? (
          <div className="sections">
            <RecordPanel
              title="Sitzung"
              editing={editing}
              onEdit={() => setEditing(true)}
              form={
                <SessionForm
                  initial={session}
                  onSubmit={onSubmit}
                  onCancel={() => setEditing(false)}
                />
              }
              actions={
                <>
                  <DangerAction
                    kind="delete"
                    confirm={{
                      title: 'Sitzung löschen?',
                      description: `Die Sitzung von ${session.patientName} am ${formatGermanDate(session.date)} wird endgültig gelöscht. Das bleibt im Änderungsprotokoll.`,
                    }}
                    onConfirm={onDelete}
                  />
                  {invoicePath ? (
                    <Link className="button ghost" to={invoicePath}>
                      {CREATE_LABELS.invoice}
                    </Link>
                  ) : null}
                </>
              }
            >
              <SessionMarkdown content={session.content} keepBreaks />
            </RecordPanel>
            {editing ? null : (
              <AuditPanel empty={session.audit.length === 0}>
                {session.audit.map((event) => (
                  <li key={event.id}>
                    <p>
                      <strong>{event.actor}</strong>
                      <span className="muted"> · {formatGermanTimestamp(event.at)}</span>
                    </p>
                    {sessionAuditLines(event).map((line, index) => (
                      <p key={`${event.id}-${index}`}>
                        {line.text}
                        {line.invoice ? (
                          line.invoice.id === null ? (
                            line.invoice.number
                          ) : (
                            <Link to={`/rechnungen/${line.invoice.id}`}>{line.invoice.number}</Link>
                          )
                        ) : null}
                        {line.suffix}
                      </p>
                    ))}
                  </li>
                ))}
              </AuditPanel>
            )}
          </div>
        ) : null}
      </section>
    </OriginProvider>
  );
}
