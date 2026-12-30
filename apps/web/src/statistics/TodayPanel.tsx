import { useEffect, useState } from 'react';
import type { TodayOverview } from '@hp/shared';
import { Link } from 'react-router';
import { ApiError, api } from '../api';
import { formatAppointmentTimeRange, formatWeekdayDate } from '../appointments/format';
import { EmptyState } from '../components/empty-state';
import { ListLoading } from '../components/list-controls';
import { openPoints } from './dashboard-state';

export function TodayPanel() {
  const [day, setDay] = useState<TodayOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api<TodayOverview>('/api/statistics/today', { signal: controller.signal })
      .then(setDay)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Der Tagesbereich ist nicht erreichbar.',
        );
      });
    return () => controller.abort();
  }, []);

  return (
    <section className="stack" aria-labelledby="today-title">
      <div className="section-head">
        <h2 id="today-title">Heute in der Praxis</h2>
        {day ? <p className="muted">{formatWeekdayDate(day.date)}</p> : null}
      </div>
      {error ? <p className="banner error">{error}</p> : null}
      {!day && !error ? <ListLoading>Tagesbereich wird geladen …</ListLoading> : null}
      {day ? (
        <div className="today-grid">
          <section className="panel stack">
            <h3>Heutige Termine</h3>
            {day.appointments.length === 0 ? (
              <EmptyState
                title="Heute keine Termine"
                actions={
                  <Link className="button ghost" to="/termine?view=calendar">
                    Zum Kalender
                  </Link>
                }
              >
                Für den heutigen Tag sind keine Termine eingetragen.
              </EmptyState>
            ) : (
              <ul className="today-list">
                {day.appointments.map((item) => (
                  <li key={item.id} className="today-appointment">
                    <Link className="today-time" to={`/termine/${item.id}`}>
                      {formatAppointmentTimeRange(item.startsAt, item.endsAt)}
                    </Link>
                    <Link className="today-patient" to={`/patienten/${item.patientId}`}>
                      {item.patientName}
                    </Link>
                    <span>
                      <Link to={`/termine/${item.id}`}>{item.title}</Link>
                      {item.changed ? (
                        <>
                          {' '}
                          <span className="pill warn">extern geändert</span>
                        </>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="panel stack">
            <h3>Offene Punkte</h3>
            <ul className="today-list">
              {openPoints(day).map((point) => (
                <li key={point.to}>
                  <Link className="today-point" to={point.to}>
                    <span>{point.label}</span>
                    <strong>{point.count}</strong>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : null}
    </section>
  );
}
