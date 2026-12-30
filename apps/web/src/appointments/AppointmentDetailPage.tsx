import { useEffect, useState, type FormEvent } from 'react';
import {
  APPOINTMENT_CANCEL_BY,
  appointmentCancelByLabel,
  type AppointmentDetail,
  type AppointmentRecord,
  type AppointmentWrite,
} from '@hp/shared';
import { useLocation, useParams } from 'react-router';
import { ApiError, api } from '../api';
import { publishTasksChanged } from './task-count';
import { toast } from 'sonner';
import { DangerButton, useDangerConfirm } from '../components/danger-action';
import { AppointmentForm } from './AppointmentForm';
import { StatusPill } from './AppointmentListPage';
import { auditLines, formatAppointmentRange, formatBerlinDateTime, toBerlinInput } from './format';
import { FieldLabel, ValidatedForm } from '../components/validated-form';
import { AuditPanel, Fact, PageHead, RecordPanel } from '../components/page-layout';
import { useRecordTrail } from '../patients/record-trail';

export function AppointmentDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const [editing, setEditing] = useState(false);
  const confirm = useDangerConfirm();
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
  const trail = useRecordTrail({
    patientId: appointment?.patientId ?? null,
    patientName: appointment?.patientName,
    tab: 'termine',
    list: { label: 'Termine', to: '/termine' },
    loading: !appointment && !error,
  });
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

  async function onSave(value: AppointmentWrite) {
    const saved = await api<AppointmentRecord>(`/api/appointments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(value),
    });
    toast.success('Termin gespeichert.');
    setNotice(saved.syncWarning);
    setEditing(false);
    setReloadKey((valueKey) => valueKey + 1);
  }

  async function onCancel(event: FormEvent) {
    event.preventDefault();
    if (!appointment) return;
    const accepted = await confirm('other', {
      title: 'Termin absagen?',
      description: `Der Termin „${appointment.title}“ (${formatAppointmentRange(appointment.startsAt, appointment.endsAt)}) bleibt sichtbar, belegt den Kalender nicht mehr und wird aus dem verbundenen Kalender entfernt.`,
      confirmLabel: 'Absagen',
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
      <PageHead
        title={appointment?.title ?? 'Termin'}
        back={trail.back}
        crumbs={trail.crumbs}
        subtitle={appointment && !trail.origin ? appointment.patientName : null}
        actions={appointment ? <StatusPill status={appointment.status} /> : null}
      />
      {error ? <p className="banner error">{error}</p> : null}
      {notice ? <p className="banner debug">{notice}</p> : null}
      {loading && !appointment ? <p>Termin wird geladen …</p> : null}
      {appointment ? (
        <div className="sections">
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
          <RecordPanel
            title="Termin"
            editing={editing && appointment.status === 'confirmed'}
            onEdit={
              appointment.status === 'confirmed'
                ? () => {
                    setCancelling(false);
                    setEditing(true);
                  }
                : null
            }
            form={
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
                onSubmit={onSave}
                onCancel={() => setEditing(false)}
              />
            }
            actions={
              appointment.status === 'confirmed' && !cancelling ? (
                <DangerButton label="Termin absagen" onClick={() => setCancelling(true)} />
              ) : null
            }
          >
            <dl className="facts columns">
              <Fact label="Patient">{appointment.patientName}</Fact>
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
                  <dd className="pre">{appointment.notes}</dd>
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
          </RecordPanel>
          {cancelling && !editing && appointment.status === 'confirmed' ? (
            <ValidatedForm className="panel" onSubmit={(event) => void onCancel(event)}>
              <h2>Termin absagen</h2>
              <div className="form-grid flat even">
                <label>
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
                <button type="button" className="button ghost" onClick={() => setCancelling(false)}>
                  Abbrechen
                </button>
                <DangerButton type="submit" label="Absagen" disabled={busy} />
              </div>
            </ValidatedForm>
          ) : null}
          <AuditPanel empty={history.length === 0}>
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
          </AuditPanel>
        </div>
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
        <div className="form-grid flat even">
          <label>
            <FieldLabel>Beginn</FieldLabel>
            <input name="startsAt" type="datetime-local" required defaultValue={proposedStart} />
          </label>
          <label>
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
