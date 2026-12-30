import type { PatientAuditChange } from '@hp/shared';
import { formatBerlinTime, formatWeekdayDate } from '../appointments/format';
import { EmptyState } from '../components/empty-state';
import { Pager } from '../components/list-controls';
import { countLabel } from '../components/list-state';
import { useListParams, useParamInput } from '../components/use-list-params';
import { auditLines } from './format';
import { AUDIT_PAGE_SIZE, auditPage } from './overview';
import { Panel } from '../components/page-layout';

export function PatientAudit({ events }: { events: PatientAuditChange[] }) {
  const { params, update, page, setPage } = useListParams();
  const access = useParamInput(params.get('access') === '1' ? '1' : '', (next) =>
    update({ access: next }),
  );
  const showAccess = access.input === '1';
  const accesses = events.filter((event) => event.kind === 'access').length;
  const result = auditPage(events, showAccess, page);

  return (
    <Panel
      title="Änderungen und Aktenzugriff"
      actions={
        <label className="checkline">
          <input
            type="checkbox"
            checked={showAccess}
            onChange={(event) => access.change(event.target.checked ? '1' : '')}
          />
          Zugriffe anzeigen ({accesses})
        </label>
      }
    >
      {result.total === 0 ? (
        <EmptyState title="Noch keine Änderungen">
          Änderungen an den Stammdaten dieses Patienten erscheinen hier.
        </EmptyState>
      ) : (
        <p className="list-summary" role="status">
          {countLabel(result.total, 'Eintrag', 'Einträge')}
        </p>
      )}
      {result.days.map((group) => (
        <div key={group.day} className="audit-day">
          <h3>{formatWeekdayDate(group.day)}</h3>
          <ul className="audit">
            {group.events.map((event) => (
              <li key={event.id}>
                <p>
                  <time className="muted" dateTime={event.at}>
                    {formatBerlinTime(event.at)}
                  </time>
                  <span className="muted"> · </span>
                  <strong>{event.actor}</strong>
                </p>
                {auditLines(event).map((line, index) => (
                  <p key={`${event.id}-${index}`}>{line}</p>
                ))}
              </li>
            ))}
          </ul>
        </div>
      ))}
      <Pager page={result.page} total={result.total} pageSize={AUDIT_PAGE_SIZE} onPage={setPage} />
    </Panel>
  );
}
