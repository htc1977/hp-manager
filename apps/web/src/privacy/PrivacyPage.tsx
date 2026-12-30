import { useEffect, useState, type FormEvent } from 'react';
import {
  canAdminister,
  canErasePatients,
  type DeletionProtocolItem,
  type PrivacySettings,
  type ProcessorRecord,
  type ProcessorWrite,
  type PurgeResult,
} from '@hp/shared';
import { ApiError, api } from '../api';
import { EmptyState, focusField } from '../components/empty-state';
import { ListLoading } from '../components/list-controls';
import { useUnsavedChanges } from '../components/unsaved-changes';
import { useAuth } from '../auth/auth-context';
import { useConfirm } from '../components/confirm-dialog';
import { formatGermanDate, formatGermanTimestamp } from '../patients/format';
import { FieldLabel, ValidatedForm, UnitInput } from '../components/validated-form';
import { retentionYears } from '../components/validation';

const emptyProcessor: ProcessorWrite = {
  name: '',
  purpose: '',
  contractedOn: '',
  notes: '',
};

export function PrivacyPage() {
  const { user } = useAuth();
  const confirm = useConfirm();
  const admin = user ? canAdminister(user.role) : false;
  const canErase = user ? canErasePatients(user.role) : false;
  const [settings, setSettings] = useState<PrivacySettings | null>(null);
  const [storedDays, setStoredDays] = useState<number | null>(null);
  const [protocols, setProtocols] = useState<DeletionProtocolItem[]>([]);
  const [processors, setProcessors] = useState<ProcessorRecord[]>([]);
  const [draft, setDraft] = useState<ProcessorWrite>(emptyProcessor);
  const [editId, setEditId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dueCount, setDueCount] = useState(0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const loads: Promise<unknown>[] = [
      api<DeletionProtocolItem[]>('/api/privacy/protocols', { signal: controller.signal }).then(
        setProtocols,
      ),
      api<ProcessorRecord[]>('/api/privacy/processors', { signal: controller.signal }).then(
        setProcessors,
      ),
    ];
    if (admin) {
      loads.push(
        api<PrivacySettings>('/api/admin/privacy-settings', { signal: controller.signal }).then(
          (stored) => {
            setSettings(stored);
            setStoredDays(stored.retentionDays);
          },
        ),
      );
    }
    if (canErase) {
      loads.push(
        api<{ count: number }>('/api/privacy/purge-due', { signal: controller.signal }).then(
          (row) => setDueCount(row.count),
        ),
      );
    }
    Promise.all(loads)
      .then(() => setLoaded(true))
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(caught instanceof ApiError ? caught.message : 'Datenschutz ist nicht erreichbar.');
      });
    return () => controller.abort();
  }, [admin, canErase]);

  const storedDraft = processors.find((row) => row.id === editId) ?? emptyProcessor;
  useUnsavedChanges(
    (settings !== null && settings.retentionDays !== storedDays) ||
      (Object.keys(emptyProcessor) as Array<keyof ProcessorWrite>).some(
        (key) => draft[key] !== storedDraft[key],
      ),
  );

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!settings) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await api<PrivacySettings>('/api/admin/privacy-settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      setSettings(saved);
      setStoredDays(saved.retentionDays);
      setNotice('Einstellungen gespeichert.');
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Die Einstellungen wurden nicht gespeichert.',
      );
    } finally {
      setSaving(false);
    }
  }

  async function purge() {
    const accepted = await confirm({
      title: 'Löschlauf starten?',
      description:
        'Vorgemerkte Patienten, deren Frist abgelaufen ist, werden endgültig entfernt. Das Protokoll bleibt.',
      confirmLabel: 'Löschlauf starten',
      danger: true,
    });
    if (!accepted) return;
    setError(null);
    try {
      const result = await api<PurgeResult>('/api/privacy/purge', { method: 'POST' });
      const fresh = await api<DeletionProtocolItem[]>('/api/privacy/protocols');
      setProtocols(fresh);
      setDueCount(0);
      setNotice(
        result.purged === 1
          ? '1 Patient endgültig gelöscht.'
          : `${result.purged} Patienten endgültig gelöscht.`,
      );
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'Der Löschlauf ist fehlgeschlagen.');
    }
  }

  async function saveProcessor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (editId === null) {
        const created = await api<ProcessorRecord>('/api/admin/processors', {
          method: 'POST',
          body: JSON.stringify(draft),
        });
        setProcessors((current) =>
          [...current, created].sort((left, right) => left.name.localeCompare(right.name, 'de')),
        );
      } else {
        const updated = await api<ProcessorRecord>(`/api/admin/processors/${editId}`, {
          method: 'PATCH',
          body: JSON.stringify(draft),
        });
        setProcessors((current) =>
          current
            .map((row) => (row.id === updated.id ? updated : row))
            .sort((left, right) => left.name.localeCompare(right.name, 'de')),
        );
      }
      setDraft(emptyProcessor);
      setEditId(null);
      setNotice('Verarbeiter gespeichert.');
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Der Verarbeiter wurde nicht gespeichert.',
      );
    } finally {
      setSaving(false);
    }
  }

  async function removeProcessor(row: ProcessorRecord) {
    const accepted = await confirm({
      title: 'Verarbeiter entfernen?',
      description: row.name,
      confirmLabel: 'Entfernen',
      danger: true,
    });
    if (!accepted) return;
    try {
      await api(`/api/admin/processors/${row.id}`, { method: 'DELETE' });
      setProcessors((current) => current.filter((item) => item.id !== row.id));
      if (editId === row.id) {
        setEditId(null);
        setDraft(emptyProcessor);
      }
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Der Verarbeiter wurde nicht entfernt.',
      );
    }
  }

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1>Datenschutz</h1>
          <p className="muted">
            Einwilligungen stehen in der Patientenakte. Hier liegen Frist, Protokoll und
            Verarbeiter.
          </p>
        </div>
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {notice ? <p className="banner note">{notice}</p> : null}
      <div className="sections">
        {admin && settings ? (
          <ValidatedForm className="panel stack" onSubmit={saveSettings}>
            <h2>Aufbewahrungsfrist</h2>
            <div className="form-grid flat sized">
              <label className="field-medium">
                <FieldLabel>Aufbewahrung</FieldLabel>
                <UnitInput unit="Tage">
                  <input
                    name="retentionDays"
                    step={1}
                    aria-describedby="retention-help"
                    type="number"
                    min={1}
                    max={36500}
                    required
                    value={settings.retentionDays || ''}
                    onChange={(event) =>
                      setSettings({ ...settings, retentionDays: Number(event.target.value) })
                    }
                  />
                </UnitInput>
              </label>
              <p className="field-help field-full" id="retention-help">
                {retentionYears(settings.retentionDays) ? (
                  <>
                    <strong>{retentionYears(settings.retentionDays)}</strong>.{' '}
                  </>
                ) : null}
                So lange bleibt die Akte eines Patienten nach der Vormerkung zur Löschung
                aufbewahrt, bevor der Löschlauf sie endgültig entfernen kann.
              </p>
            </div>
            <div className="form-actions">
              <button type="submit" className="button" disabled={saving}>
                Speichern
              </button>
            </div>
          </ValidatedForm>
        ) : null}
        {canErase ? (
          <section className="panel stack">
            <h2>Löschlauf</h2>
            <p className="muted">
              {dueCount === 0
                ? 'Derzeit ist kein vorgemerkter Patient fällig.'
                : dueCount === 1
                  ? '1 vorgemerkter Patient ist fällig.'
                  : `${dueCount} vorgemerkte Patienten sind fällig.`}
            </p>
            <div className="form-actions">
              <button
                type="button"
                className="button danger"
                disabled={dueCount === 0}
                onClick={() => void purge()}
              >
                Löschlauf starten
              </button>
            </div>
          </section>
        ) : null}
        <section className="panel stack">
          <h2>Löschprotokoll</h2>
          {!loaded ? (
            error ? null : (
              <ListLoading>Protokoll wird geladen …</ListLoading>
            )
          ) : protocols.length === 0 ? (
            <EmptyState title="Noch keine endgültige Löschung">
              Ein Eintrag entsteht, sobald ein Löschlauf die Akte eines vorgemerkten Patienten nach
              Ablauf der Aufbewahrungsfrist entfernt.
            </EmptyState>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Gelöscht</th>
                    <th>Patienten-Id</th>
                    <th>Fristende</th>
                    <th>Lauf</th>
                    <th>Vorgemerkt von</th>
                    <th>Umfang</th>
                  </tr>
                </thead>
                <tbody>
                  {protocols.map((row) => (
                    <tr key={row.id}>
                      <td>{formatGermanTimestamp(row.purgedAt)}</td>
                      <td>{row.patientId}</td>
                      <td>{formatGermanDate(row.purgeAfter)}</td>
                      <td>{row.actor}</td>
                      <td>{row.requestedBy}</td>
                      <td>{scopeOf(row)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="panel stack" id="processors">
          <h2>Auftragsverarbeitung</h2>
          {admin ? (
            <ValidatedForm className="stack" onSubmit={saveProcessor}>
              <div className="form-grid flat sized">
                <label className="field-long">
                  <FieldLabel>Name</FieldLabel>
                  <input
                    name="name"
                    required
                    maxLength={200}
                    value={draft.name}
                    onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                  />
                </label>
                <label className="field-long">
                  <FieldLabel>Zweck</FieldLabel>
                  <input
                    name="purpose"
                    required
                    maxLength={500}
                    value={draft.purpose}
                    onChange={(event) => setDraft({ ...draft, purpose: event.target.value })}
                  />
                </label>
                <label className="field-medium">
                  <FieldLabel>Vertragsdatum</FieldLabel>
                  <input
                    name="contractedOn"
                    type="date"
                    required
                    value={draft.contractedOn}
                    onChange={(event) => setDraft({ ...draft, contractedOn: event.target.value })}
                  />
                </label>
                <label className="field-full">
                  <FieldLabel>Notiz</FieldLabel>
                  <textarea
                    name="notes"
                    maxLength={2000}
                    value={draft.notes}
                    onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
                  />
                </label>
              </div>
              <div className="form-actions">
                {editId !== null ? (
                  <button
                    type="button"
                    className="button ghost"
                    onClick={() => {
                      setEditId(null);
                      setDraft(emptyProcessor);
                    }}
                  >
                    Abbrechen
                  </button>
                ) : null}
                <button type="submit" className="button" disabled={saving}>
                  {editId === null ? 'Verarbeiter anlegen' : 'Speichern'}
                </button>
              </div>
            </ValidatedForm>
          ) : null}
          {!loaded ? (
            error ? null : (
              <ListLoading>Verarbeiter werden geladen …</ListLoading>
            )
          ) : processors.length === 0 ? (
            <EmptyState
              title="Noch kein Verarbeiter"
              actions={
                admin ? (
                  <button
                    type="button"
                    className="button ghost"
                    onClick={() => focusField('#processors input[name="name"]')}
                  >
                    Zum Formular
                  </button>
                ) : null
              }
            >
              Hier werden Dienstleister geführt, die im Auftrag der Praxis personenbezogene Daten
              verarbeiten.{admin ? '' : ' Die Liste pflegt die Administration.'}
            </EmptyState>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Zweck</th>
                    <th>Vertrag</th>
                    <th>Notiz</th>
                    {admin ? <th className="actions">Aktionen</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {processors.map((row) => (
                    <tr key={row.id}>
                      <td>{row.name}</td>
                      <td>{row.purpose}</td>
                      <td>{formatGermanDate(row.contractedOn)}</td>
                      <td>{row.notes}</td>
                      {admin ? (
                        <td className="actions">
                          <div className="row-actions">
                            <button
                              type="button"
                              className="button ghost"
                              onClick={() => {
                                setEditId(row.id);
                                setDraft({
                                  name: row.name,
                                  purpose: row.purpose,
                                  contractedOn: row.contractedOn,
                                  notes: row.notes,
                                });
                              }}
                            >
                              Ändern
                            </button>
                            <button
                              type="button"
                              className="button danger-ghost"
                              onClick={() => removeProcessor(row)}
                            >
                              Entfernen
                            </button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </section>
  );
}

function scopeOf(row: DeletionProtocolItem): string {
  return [
    `${row.sessions} Sitzungen`,
    `${row.appointments} Termine`,
    `${row.anamneses} Anamnesen`,
    `${row.therapyPlans} Therapiepläne`,
    `${row.documents} Dokumente`,
    `${row.invoices} Rechnungen`,
    `${row.consents} Einwilligungen`,
  ].join(', ');
}
