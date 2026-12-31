import { useEffect, useState } from 'react';
import {
  anamnesisFillStatusLabel,
  type AnamnesisListItem,
  type AnamnesisRecord,
  type AnamnesisTemplateOption,
} from '@hp/shared';
import { OriginLink as Link } from '../components/origin';
import { ApiError, api } from '../api';
import { EmptyState } from '../components/empty-state';
import { LinkRow, ListLoading } from '../components/list-controls';
import { formatGermanDate, formatGermanTimestamp } from '../patients/format';
import { CreateAction, ListTable, OpenAction, Panel, RowActions } from '../components/page-layout';

export function PatientAnamneses({ patientId }: { patientId: number }) {
  const [items, setItems] = useState<AnamnesisListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [assigning, setAssigning] = useState(false);
  const [templates, setTemplates] = useState<AnamnesisTemplateOption[] | null>(null);
  const [templateId, setTemplateId] = useState(0);
  const [sending, setSending] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    api<AnamnesisListItem[]>(`/api/patients/${patientId}/anamneses`, { signal: controller.signal })
      .then(setItems)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setItems(null);
        setError(
          caught instanceof ApiError ? caught.message : 'Die Anamnesen sind nicht erreichbar.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [patientId, reloadKey]);

  function openAssign() {
    setAssigning(true);
    setError(null);
    setNotice(null);
    if (templates) return;
    api<AnamnesisTemplateOption[]>('/api/anamnesis-templates/options')
      .then((rows) => {
        setTemplates(rows);
        setTemplateId(rows[0]?.id ?? 0);
      })
      .catch((caught: unknown) => {
        setError(
          caught instanceof ApiError ? caught.message : 'Die Vorlagen sind nicht erreichbar.',
        );
      });
  }

  async function assign() {
    if (templateId === 0 || sending) return;
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      await api<AnamnesisRecord>(`/api/patients/${patientId}/anamneses/assign`, {
        method: 'POST',
        body: JSON.stringify({ templateId }),
      });
      setNotice('Die E-Mail mit dem einmaligen Portal-Link ist unterwegs.');
      setAssigning(false);
      setReloadKey((value) => value + 1);
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Die Anamnese konnte nicht zugewiesen werden.',
      );
    } finally {
      setSending(false);
    }
  }

  const empty = !error && items?.length === 0;
  const actions = (
    <>
      <button type="button" className="button ghost" onClick={openAssign}>
        Anamnese zuweisen
      </button>
      <CreateAction kind="anamnesis" to={`/patienten/${patientId}/anamnesen/neu`} />
    </>
  );

  return (
    <Panel id="anamnesen" title="Anamnesen" actions={actions}>
      {notice ? <p className="banner note">{notice}</p> : null}
      {error ? <p className="banner error">{error}</p> : null}
      {assigning ? (
        <div className="stack assign-form">
          <h3>Anamnese zuweisen</h3>
          {templates && templates.length === 0 ? (
            <p className="muted">Es gibt keine aktive Anamnese-Vorlage.</p>
          ) : (
            <div className="form-grid flat">
              <label className="span-2">
                Vorlage
                <select
                  aria-label="Vorlage"
                  value={templateId === 0 ? '' : String(templateId)}
                  onChange={(event) => setTemplateId(Number(event.target.value))}
                >
                  {templates === null ? <option value="">Vorlagen werden geladen …</option> : null}
                  {(templates ?? []).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          <p className="muted">
            Der Patient erhält eine E-Mail mit einem einmaligen Link zum Ausfüllen. Der Link richtet
            kein Portal-Konto ein.
          </p>
          <div className="form-actions">
            <button type="button" className="button ghost" onClick={() => setAssigning(false)}>
              Abbrechen
            </button>
            <button
              type="button"
              className="button"
              disabled={sending || templateId === 0}
              onClick={() => void assign()}
            >
              {sending ? 'Wird gesendet …' : 'Zuweisen'}
            </button>
          </div>
        </div>
      ) : null}
      {loading && !items ? <ListLoading>Anamnesen werden geladen …</ListLoading> : null}
      {empty ? (
        <EmptyState title="Noch keine Anamnese">
          Ein Bogen lässt sich hier in der Praxis ausfüllen oder dem Patienten zum Ausfüllen im
          Portal zuweisen.
        </EmptyState>
      ) : null}
      {items && items.length > 0 ? (
        <ListTable columns={['Datum', 'Vorlage', 'Status', 'Auszug']}>
          {(items ?? []).map((item) => (
            <LinkRow key={item.id} to={`/patienten/${patientId}/anamnesen/${item.id}`}>
              <td className="card-title">
                <Link className="row-link" to={`/patienten/${patientId}/anamnesen/${item.id}`}>
                  {formatGermanDate(item.date)}
                </Link>
              </td>
              <td data-label="Vorlage">
                <span>
                  {item.templateName}
                  {item.portal ? <span className="muted"> · Portal</span> : null}
                </span>
              </td>
              <td data-label="Status">
                <span>
                  {anamnesisFillStatusLabel(
                    item.fillStatus,
                    item.completedAt ? formatGermanTimestamp(item.completedAt) : null,
                  )}
                  {item.changedAt ? ` · geändert am ${formatGermanTimestamp(item.changedAt)}` : ''}
                  {item.portal && (item.fillStatus === 'open' || item.fillStatus === 'started') ? (
                    <span className="muted">
                      {' '}
                      · zugewiesen {formatGermanDate(item.date)}
                      {item.linkExpiresAt
                        ? ` · Link bis ${formatGermanTimestamp(item.linkExpiresAt)}`
                        : ''}
                    </span>
                  ) : null}
                </span>
              </td>
              <td data-label="Auszug">{item.excerpt || '—'}</td>
              <RowActions>
                <OpenAction
                  name={`Anamnese ${item.templateName}`}
                  to={`/patienten/${patientId}/anamnesen/${item.id}`}
                />
              </RowActions>
            </LinkRow>
          ))}
        </ListTable>
      ) : null}
    </Panel>
  );
}
