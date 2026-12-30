import { useEffect, useState } from 'react';
import { canIssueInvoices, type SessionListItem } from '@hp/shared';
import { OriginLink as Link } from '../components/origin';
import { ApiError, api } from '../api';
import { EmptyState } from '../components/empty-state';
import { useAuth } from '../auth/auth-context';
import { formatGermanDate } from '../patients/format';
import { LinkRow, ListLoading } from '../components/list-controls';
import { CreateInvoiceAction, SessionBillingCell, SessionExcerpt } from './SessionListParts';
import { formatSessionTiming, newInvoicePath } from './format';
import { CreateAction, ListTable, OpenAction, Panel, RowActions } from '../components/page-layout';

export function PatientSessions({ patientId }: { patientId: number }) {
  const [items, setItems] = useState<SessionListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [selected, setSelected] = useState<number[]>([]);
  const { user } = useAuth();
  const canIssue = user ? canIssueInvoices(user.role) : false;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api<SessionListItem[]>(`/api/patients/${patientId}/sessions`, { signal: controller.signal })
      .then(setItems)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setItems(null);
        setError(
          caught instanceof ApiError ? caught.message : 'Die Sitzungen sind nicht erreichbar.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [patientId, reloadKey]);

  const chosen = (items ?? [])
    .filter((item) => item.billingStatus === 'unbilled' && selected.includes(item.id))
    .map((item) => item.id);

  const empty = !error && items?.length === 0;

  return (
    <Panel
      id="sitzungen"
      title="Sitzungen"
      actions={
        <>
          {canIssue && !empty ? (
            <CreateInvoiceAction
              href={chosen.length === 0 ? null : newInvoicePath(patientId, chosen)}
            />
          ) : null}
          <CreateAction kind="session" to={`/patienten/${patientId}/sitzungen/neu`} />
        </>
      }
    >
      {error ? <p className="banner error">{error}</p> : null}
      {loading && !items ? <ListLoading>Sitzungen werden geladen …</ListLoading> : null}
      {empty ? (
        <EmptyState title="Noch keine Sitzungen">
          Hier stehen die Sitzungsnotizen dieses Patienten mit Datum, Dauer und Abrechnungsstand.
        </EmptyState>
      ) : null}
      {items && items.length > 0 ? (
        <ListTable
          className="session-list"
          columns={[canIssue ? 'Auswahl' : null, 'Datum', 'Zeit', 'Inhalt', 'Abrechnung']}
        >
          {(items ?? []).map((session) => (
            <LinkRow key={session.id} to={`/patienten/${patientId}/sitzungen/${session.id}`}>
              {canIssue ? (
                <td className="row-control card-select" data-label="Auswahl">
                  {session.billingStatus === 'unbilled' ? (
                    <input
                      type="checkbox"
                      checked={selected.includes(session.id)}
                      aria-label={`Sitzung vom ${formatGermanDate(session.date)} auswählen`}
                      onChange={(event) =>
                        setSelected((current) =>
                          event.target.checked
                            ? [...current, session.id]
                            : current.filter((id) => id !== session.id),
                        )
                      }
                    />
                  ) : null}
                </td>
              ) : null}
              <td className="card-title">
                <Link className="row-link" to={`/patienten/${patientId}/sitzungen/${session.id}`}>
                  {formatGermanDate(session.date)}
                </Link>
              </td>
              <td data-label="Zeit">{formatSessionTiming(session)}</td>
              <SessionExcerpt text={session.excerpt} />
              <td className="row-control" data-label="Abrechnung">
                <SessionBillingCell
                  session={session}
                  onChanged={() => setReloadKey((value) => value + 1)}
                  onError={setError}
                />
              </td>
              <RowActions>
                <OpenAction
                  name={`Sitzung vom ${formatGermanDate(session.date)}`}
                  to={`/patienten/${patientId}/sitzungen/${session.id}`}
                />
              </RowActions>
            </LinkRow>
          ))}
        </ListTable>
      ) : null}
    </Panel>
  );
}
