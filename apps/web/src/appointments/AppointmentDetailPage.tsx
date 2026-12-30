import { useEffect, useState, type FormEvent } from 'react';
import {
  APPOINTMENT_CANCEL_BY,
  appointmentCancelByLabel,
  type AppointmentDetail,
  type AppointmentRecord,
  type AppointmentWrite,
} from '@hp/shared';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { ApiError, api } from '../api';
import { publishTasksChanged } from './task-count';
import { toast } from 'sonner';
import { BackButton } from '../components/back-button';
import { useConfirm } from '../components/confirm-dialog';
import { AppointmentForm } from './AppointmentForm';
import { StatusPill } from './AppointmentListPage';
import { auditLines, formatAppointmentRange, formatBerlinDateTime, toBerlinInput } from './format';
import { FieldLabel, ValidatedForm } from '../components/validated-form';

export function AppointmentDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const flashed = (location.state as { syncWarning?: string | null } | null)?.syncWarning ?? null;
  const [appointment, setAppointment] = useState<AppointmentDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(flashed);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelledBy, setCancelledBy] = useState<'patient' | 'practice'>('patient');
  const [cancelReason, setCancelReason] = useState('');
  const history = (appointment?.audit ?? [])
    .map((event) => ({ event, lines: auditLines(event) }))
    .filter(({ lines }) => lines.length > 0);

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
      publishTasksChanged();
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

  function discardEdits() {
    if (location.key === 'default') {
      navigate('/termine');
      return;
    }
    navigate(-1);
  }

  async function onSave(value: AppointmentWrite) {
    const saved = await api<AppointmentRecord>(`/api/appointments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(value),
    });
    toast.success('Termin gespeichert.');
    setNotice(saved.syncWarning);
    setReloadKey((valueKey) => valueKey + 1);
  }

  async function onCancel(event: FormEvent) {
    event.preventDefault();
    const accepted = await confirm({
      title: 'Termin absagen?',
      description:
        'Der Termin bleibt sichtbar, belegt den Kalender nicht mehr und wird aus dem verbundenen Kalender entfernt.',
      confirmLabel: 'Absagen',
      danger: true,
    });
    if (!accepted) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await api<AppointmentRecord>(`/api/appointments/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ cancelledBy, cancelReason }),
      });
      setNotice(saved.syncWarning);
      setCancelling(false);
      setReloadKey((value) => value + 1);
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'Der Termin wurde nicht abgesagt.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="page">
      <header className="page-head">
        <div className="page-title">
          <BackButton fallback="/termine" />
          <div>
            <p className="crumb">
              <Link to="/termine">Termine</Link>
            </p>
            <h1>{appointment?.title ?? 'Termin'}</h1>
            {appointment ? <p className="muted">{appointment.patientName}</p> : null}
          </div>
        </div>
        {appointment ? <StatusPill status={appointment.status} /> : null}
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {notice ? <p className="banner debug">{notice}</p> : null}
      {loading && !appointment ? <p>Termin wird geladen …</p> : null}
      {appointment ? (
        <>
          {appointment.pendingSync &&
          appointment.status === 'confirmed' &&
          appointment.caldavConfigured ? (
            <p className="banner debug">
              Noch nicht mit dem externen Kalender abgeglichen.
              {appointment.lastCaldavSyncAt
                ? ` Letzter erfolgreicher Abgleich: ${formatBerlinDateTime(appointment.lastCaldavSyncAt)}.`
                : ''}
            </p>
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
                  onCancel={discardEdits}
                />
              </div>
              {cancelling ? (
                <ValidatedForm className="panel" onSubmit={(event) => void onCancel(event)}>
                  <h2>Termin absagen</h2>
                  <div className="form-grid flat sized">
                    <label className="field-medium">
                      <FieldLabel>Abgesagt</FieldLabel>
                      <select
                        value={cancelledBy}
                        onChange={(event) =>
                          setCancelledBy(event.target.value as 'patient' | 'practice')
                        }
                      >
                        {APPOINTMENT_CANCEL_BY.map((item) => (
                          <option key={item.key} value={item.key}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field-full">
                      <FieldLabel>Grund</FieldLabel>
                      <textarea
                        maxLength={500}
                        value={cancelReason}
                        onChange={(event) => setCancelReason(event.target.value)}
                      />
                    </label>
                  </div>
                  <div className="form-actions">
                    <button
                      type="button"
                      className="button ghost"
                      onClick={() => setCancelling(false)}
                    >
                      Abbrechen
                    </button>
                    <button type="submit" className="button" disabled={busy}>
                      Absagen
                    </button>
                  </div>
                </ValidatedForm>
              ) : (
                <div className="form-actions">
                  <button
                    type="button"
                    className="button ghost"
                    onClick={() => setCancelling(true)}
                  >
                    Termin absagen
                  </button>
                </div>
              )}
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
              {appointment.status === 'cancelled' ? (
                <>
                  <div>
                    <dt>Abgesagt</dt>
                    <dd>
                      {appointment.cancelledBy
                        ? appointmentCancelByLabel(appointment.cancelledBy)
                        : 'abgesagt'}
                    </dd>
                  </div>
                  {appointment.cancelReason ? (
                    <div>
                      <dt>Grund</dt>
                      <dd>{appointment.cancelReason}</dd>
                    </div>
                  ) : null}
                </>
              ) : null}
            </dl>
          )}
          <h2>Änderungen</h2>
          {history.length === 0 ? (
            <p className="muted">Noch keine Änderungen.</p>
          ) : (
            <ul className="audit">
              {history.map(({ event, lines }) => (
                <li key={event.id}>
                  <p>
                    <strong>{event.actor}</strong>
                    <span className="muted"> · {formatBerlinDateTime(event.at)}</span>
                  </p>
                  {lines.map((line, index) => (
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
      <ValidatedForm onSubmit={onAdjust}>
        <div className="form-grid flat sized">
          <label className="field-medium">
            <FieldLabel>Beginn</FieldLabel>
            <input name="startsAt" type="datetime-local" required defaultValue={proposedStart} />
          </label>
          <label className="field-medium">
            <FieldLabel>Ende</FieldLabel>
            <input name="endsAt" type="datetime-local" required defaultValue={proposedEnd} />
          </label>
        </div>
        <div className="form-actions">
          <button type="submit" className="button ghost" disabled={busy}>
            Manuell anpassen
          </button>
        </div>
      </ValidatedForm>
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
