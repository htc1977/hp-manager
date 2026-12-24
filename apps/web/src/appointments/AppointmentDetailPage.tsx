import { useEffect, useState, type FormEvent } from 'react';
import type { AppointmentDetail, AppointmentRecord, AppointmentWrite } from '@hp/shared';
import { Link, useLocation, useParams } from 'react-router';
import { ApiError, api } from '../api';
import { AppointmentForm } from './AppointmentForm';
import { StatusPill } from './AppointmentListPage';
import { auditLines, formatAppointmentRange, formatBerlinDateTime, toBerlinInput } from './format';

export function AppointmentDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const flashed = (location.state as { syncWarning?: string | null } | null)?.syncWarning ?? null;
  const [appointment, setAppointment] = useState<AppointmentDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(flashed);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api<AppointmentDetail>(`/api/appointments/${id}`, { signal: controller.signal })
      .then(setAppointment)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setAppointment(null);
        setError(caught instanceof ApiError ? caught.message : 'Der Termin ist nicht erreichbar.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [id, reloadKey]);

  async function decide(action: string, extra?: Record<string, string>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await api<AppointmentRecord>(`/api/appointments/${id}/decision`, {
        method: 'POST',
        body: JSON.stringify({ action, ...extra }),
      });
      setNotice(saved.syncWarning);
      setReloadKey((value) => value + 1);
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Die Entscheidung wurde nicht gespeichert.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function onSave(value: AppointmentWrite) {
    const saved = await api<AppointmentRecord>(`/api/appointments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(value),
    });
    setNotice(saved.syncWarning);
    setReloadKey((valueKey) => valueKey + 1);
  }

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <p className="crumb">
            <Link to="/termine">Termine</Link>
          </p>
          <h1>{appointment?.title ?? 'Termin'}</h1>
          {appointment ? <p className="muted">{appointment.patientName}</p> : null}
        </div>
        {appointment ? <StatusPill status={appointment.status} /> : null}
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {notice ? <p className="banner debug">{notice}</p> : null}
      {loading && !appointment ? <p>Termin wird geladen …</p> : null}
      {appointment ? (
        <>
          {appointment.pendingSync && appointment.status === 'confirmed' ? (
            <p className="banner debug">Der Termin ist noch nicht im Kalender.</p>
          ) : null}
          {appointment.status === 'externally_changed' ? (
            <ChangedPanel appointment={appointment} busy={busy} onDecide={decide} />
          ) : null}
          {appointment.status === 'externally_deleted' ? (
            <DeletedPanel busy={busy} hasTask={appointment.openTask !== null} onDecide={decide} />
          ) : null}
          {appointment.status === 'confirmed' ? (
            <>
              <h2>Termin</h2>
              <div className="panel">
                <AppointmentForm
                  key={reloadKey}
                  initial={{
                    patientId: appointment.patientId,
                    title: appointment.title,
                    startsAt: toBerlinInput(appointment.startsAt),
                    endsAt: toBerlinInput(appointment.endsAt),
                    location: appointment.location,
                    notes: appointment.notes,
                  }}
                  patientName={appointment.patientName}
                  excludeId={appointment.id}
                  submitLabel="Speichern"
                  onSubmit={onSave}
                />
              </div>
            </>
          ) : (
            <dl className="facts">
              <div>
                <dt>Zeit</dt>
                <dd>{formatAppointmentRange(appointment.startsAt, appointment.endsAt)}</dd>
              </div>
              {appointment.location ? (
                <div>
                  <dt>Ort</dt>
                  <dd>{appointment.location}</dd>
                </div>
              ) : null}
              {appointment.notes ? (
                <div>
                  <dt>Notiz</dt>
                  <dd>{appointment.notes}</dd>
                </div>
              ) : null}
            </dl>
          )}
          <h2>Änderungen</h2>
          {appointment.audit.length === 0 ? (
            <p className="muted">Noch keine Änderungen.</p>
          ) : (
            <ul className="audit">
              {appointment.audit.map((event) => (
                <li key={event.id}>
                  <p>
                    <strong>{event.actor}</strong>
                    <span className="muted"> · {formatBerlinDateTime(event.at)}</span>
                  </p>
                  {auditLines(event).map((line, index) => (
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

function ChangedPanel({
  appointment,
  busy,
  onDecide,
}: {
  appointment: AppointmentDetail;
  busy: boolean;
  onDecide: (action: string, extra?: Record<string, string>) => Promise<void>;
}) {
  const proposedStart = appointment.proposedStartsAt
    ? toBerlinInput(appointment.proposedStartsAt)
    : '';
  const proposedEnd = appointment.proposedEndsAt ? toBerlinInput(appointment.proposedEndsAt) : '';

  function onAdjust(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void onDecide('adjust', {
      startsAt: String(data.get('startsAt') ?? ''),
      endsAt: String(data.get('endsAt') ?? ''),
    });
  }

  return (
    <div className="panel decision">
      <h2>Extern geändert</h2>
      <p>
        Bisher {formatAppointmentRange(appointment.startsAt, appointment.endsAt)}. Im Kalender{' '}
        {appointment.proposedStartsAt && appointment.proposedEndsAt
          ? formatAppointmentRange(appointment.proposedStartsAt, appointment.proposedEndsAt)
          : 'ohne Zeit'}
        .
      </p>
      <div className="form-actions">
        <button
          type="button"
          className="button"
          disabled={busy}
          onClick={() => void onDecide('accept')}
        >
          Übernehmen
        </button>
        <button
          type="button"
          className="button ghost"
          disabled={busy}
          onClick={() => void onDecide('reject')}
        >
          Ablehnen
        </button>
      </div>
      <form onSubmit={onAdjust}>
        <div className="form-grid flat">
          <label>
            Beginn
            <input name="startsAt" type="datetime-local" required defaultValue={proposedStart} />
          </label>
          <label>
            Ende
            <input name="endsAt" type="datetime-local" required defaultValue={proposedEnd} />
          </label>
        </div>
        <div className="form-actions">
          <button type="submit" className="button ghost" disabled={busy}>
            Manuell anpassen
          </button>
        </div>
      </form>
    </div>
  );
}

function DeletedPanel({
  busy,
  hasTask,
  onDecide,
}: {
  busy: boolean;
  hasTask: boolean;
  onDecide: (action: string) => Promise<void>;
}) {
  return (
    <div className="panel decision">
      <h2>Extern gelöscht</h2>
      <p>Der Termin erzeugt keine Erinnerung, solange er nicht reaktiviert wird.</p>
      <div className="form-actions">
        <button
          type="button"
          className="button"
          disabled={busy}
          onClick={() => void onDecide('reactivate')}
        >
          Reaktivieren
        </button>
        {hasTask ? (
          <button
            type="button"
            className="button ghost"
            disabled={busy}
            onClick={() => void onDecide('acknowledge')}
          >
            Zur Kenntnis nehmen
          </button>
        ) : null}
      </div>
    </div>
  );
}
