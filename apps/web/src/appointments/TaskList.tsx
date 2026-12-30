import { useEffect, useState } from 'react';
import {
  appointmentTaskKindLabel,
  type AppointmentTaskItem,
  type AppointmentTaskListResponse,
} from '@hp/shared';
import { Link } from 'react-router';
import { ApiError, api } from '../api';
import { EmptyState } from '../components/empty-state';
import { formatAppointmentRange, formatBerlinDateTime } from './format';
import { publishTasksChanged } from './task-count';

export function TaskList({
  limit,
  onCount,
}: {
  limit?: number;
  onCount?: (count: number) => void;
}) {
  const [data, setData] = useState<AppointmentTaskListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api<AppointmentTaskListResponse>('/api/appointment-tasks?status=open', {
      signal: controller.signal,
    })
      .then((result) => {
        setData(result);
        onCount?.(result.total);
        publishTasksChanged(result.total);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError
            ? caught.message
            : 'Die Kalenderkonflikte sind nicht erreichbar.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reloadKey, onCount]);

  async function decide(task: AppointmentTaskItem, action: string) {
    setBusyId(task.id);
    setError(null);
    try {
      await api(`/api/appointments/${task.appointmentId}/decision`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      setReloadKey((value) => value + 1);
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Die Entscheidung wurde nicht gespeichert.',
      );
    } finally {
      setBusyId(null);
    }
  }

  const items = (data?.items ?? []).slice(0, limit ?? data?.items.length ?? 0);

  return (
    <div>
      {error ? <p className="banner error">{error}</p> : null}
      {loading && !data ? <p>Kalenderkonflikte werden geladen …</p> : null}
      {!loading && !error && data && items.length === 0 ? (
        <EmptyState
          title="Keine offenen Kalenderkonflikte"
          actions={
            <Link className="button ghost" to="/termine">
              Zum Kalender
            </Link>
          }
        >
          Hier erscheinen Einträge, wenn ein Termin im angebundenen externen Kalender verschoben
          oder gelöscht wurde und eine Entscheidung der Praxis braucht.
        </EmptyState>
      ) : null}
      {items.length > 0 ? (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Änderung</th>
                <th>Termin</th>
                <th className="actions">Aktionen</th>
              </tr>
            </thead>
            <tbody>
              {items.map((task) => (
                <tr key={task.id}>
                  <td>
                    <p>{task.message}</p>
                    <p className="muted">
                      {appointmentTaskKindLabel(task.kind)} · {formatBerlinDateTime(task.createdAt)}
                    </p>
                  </td>
                  <td>
                    <Link className="row-link" to={`/termine/${task.appointmentId}`}>
                      {task.patientName}: {task.title}
                    </Link>
                    <p className="muted">
                      {task.kind === 'moved' && task.proposedStartsAt && task.proposedEndsAt
                        ? `Kalender ${formatAppointmentRange(task.proposedStartsAt, task.proposedEndsAt)}`
                        : formatAppointmentRange(task.startsAt, task.endsAt)}
                    </p>
                  </td>
                  <td className="actions">
                    <TaskActions task={task} busy={busyId === task.id} onDecide={decide} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

function TaskActions({
  task,
  busy,
  onDecide,
}: {
  task: AppointmentTaskItem;
  busy: boolean;
  onDecide: (task: AppointmentTaskItem, action: string) => Promise<void>;
}) {
  if (task.kind === 'deleted') {
    return (
      <>
        <button
          type="button"
          className="button"
          disabled={busy}
          onClick={() => void onDecide(task, 'reactivate')}
        >
          Reaktivieren
        </button>{' '}
        <button
          type="button"
          className="button ghost"
          disabled={busy}
          onClick={() => void onDecide(task, 'acknowledge')}
        >
          Kenntnis
        </button>
      </>
    );
  }
  return (
    <>
      <button
        type="button"
        className="button"
        disabled={busy}
        onClick={() => void onDecide(task, 'accept')}
      >
        Übernehmen
      </button>{' '}
      <button
        type="button"
        className="button ghost"
        disabled={busy}
        onClick={() => void onDecide(task, 'reject')}
      >
        Ablehnen
      </button>
    </>
  );
}
