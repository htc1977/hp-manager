import { useEffect, useState, type KeyboardEvent } from 'react';
import type { PatientDetail, PatientWrite } from '@hp/shared';
import { Link, useParams, useSearchParams } from 'react-router';
import { ApiError, api } from '../api';
import { toast } from 'sonner';
import { BackButton } from '../components/back-button';
import { PatientAppointments } from '../appointments/PatientAppointments';
import { formatBerlinDateTime } from '../appointments/format';
import { PatientDocuments } from './PatientDocuments';
import { PatientPrescriptions } from './PatientPrescriptions';
import { PatientPortalAccess } from './PatientPortalAccess';
import { PatientActiveSwitch } from './PatientActiveSwitch';
import { PatientForm } from './PatientForm';
import { PatientAnamneses } from '../anamnesis/PatientAnamneses';
import { PatientSessions } from '../sessions/PatientSessions';
import { PatientTherapyPlans } from '../therapy/PatientTherapyPlans';
import { PatientConsents } from '../privacy/PatientConsents';
import { PatientDeletionPanel } from '../privacy/PatientDeletion';
import { auditLines, formatGermanDate, formatGermanTimestamp } from './format';

const TABS = [
  { key: 'stammdaten', label: 'Stammdaten und Kennzahlen' },
  { key: 'termine', label: 'Termine' },
  { key: 'sitzungen', label: 'Sitzungen' },
  { key: 'anamnesen', label: 'Anamnesen' },
  { key: 'therapieplaene', label: 'Therapiepläne' },
  { key: 'rezepte', label: 'Rezepte' },
  { key: 'dokumente', label: 'Dokumente' },
  { key: 'einwilligungen', label: 'Einwilligungen und Patientenportal' },
  { key: 'aenderungen', label: 'Änderungen und Aktenzugriff' },
] as const;

type TabKey = (typeof TABS)[number]['key'];

export function PatientDetailPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const [patient, setPatient] = useState<PatientDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [formKey, setFormKey] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const tab = tabOf(params.get('tab'), window.location.hash);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api<PatientDetail>(`/api/patients/${id}`, { signal: controller.signal })
      .then(setPatient)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setPatient(null);
        setError(caught instanceof ApiError ? caught.message : 'Der Patient ist nicht erreichbar.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [id, reloadKey]);

  useEffect(() => {
    if (window.location.hash === '#sitzungen' && params.get('tab') !== 'sitzungen') {
      setParams({ tab: 'sitzungen' }, { replace: true });
    }
  }, [params, setParams]);

  async function onSubmit(value: PatientWrite) {
    await api(`/api/patients/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(value),
    });
    toast.success('Patientendaten gespeichert.');
    const fresh = await api<PatientDetail>(`/api/patients/${id}`);
    setPatient(fresh);
    setFormKey((current) => current + 1);
  }

  function selectTab(next: TabKey) {
    if (next === tab) return;
    setParams({ tab: next });
  }

  function onTabKey(event: KeyboardEvent<HTMLDivElement>) {
    const index = TABS.findIndex((item) => item.key === tab);
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const delta = event.key === 'ArrowRight' ? 1 : -1;
      const next = TABS[(index + delta + TABS.length) % TABS.length];
      if (next) selectTab(next.key);
    }
  }

  return (
    <section className="page">
      <header className="page-head">
        <div className="page-title">
          <BackButton fallback="/patienten" />
          <div>
            <p className="crumb">
              <Link to="/patienten">Patienten</Link>
            </p>
            <h1>{patient?.name ?? 'Patient'}</h1>
          </div>
        </div>
        {patient ? (
          <div className="head-actions">
            <PatientActiveSwitch
              id={patient.id}
              name={patient.name}
              active={patient.active}
              caption="Aktiv"
              disabled={patient.deletion !== null}
              onChanged={() => setReloadKey((current) => current + 1)}
              onError={setError}
            />
            <PatientDeletionPanel
              patientId={patient.id}
              patientName={patient.name}
              deletion={patient.deletion}
              onChanged={() => setReloadKey((current) => current + 1)}
              onError={setError}
            />
          </div>
        ) : null}
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {loading && !patient ? <p>Patient wird geladen …</p> : null}
      {patient ? (
        <>
          {patient.deletion ? (
            <PatientDeletionPanel
              patientId={patient.id}
              patientName={patient.name}
              deletion={patient.deletion}
              onChanged={() => setReloadKey((current) => current + 1)}
              onError={setError}
              noticeOnly
            />
          ) : null}
          <div
            className="patient-tabs"
            role="tablist"
            aria-label="Patientenakte"
            onKeyDown={onTabKey}
          >
            {TABS.map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                id={`tab-${item.key}`}
                aria-selected={tab === item.key}
                aria-controls={`panel-${item.key}`}
                className={tab === item.key ? 'button' : 'button ghost'}
                onClick={() => selectTab(item.key)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
            {tab === 'stammdaten' ? (
              <>
                <h2>Stammdaten</h2>
                <div className="panel">
                  <PatientForm
                    key={`${patient.id}-${formKey}`}
                    initial={patient}
                    submitLabel="Speichern"
                    readOnly={patient.deletion !== null}
                    onSubmit={onSubmit}
                  />
                </div>
                <h2>Kennzahlen</h2>
                <div className="kpi-grid">
                  <Indicator
                    title="Offene Rechnungen"
                    value={String(patient.indicators.openInvoices)}
                    empty="0"
                  />
                  <Indicator
                    title="Letzte Sitzung"
                    value={
                      patient.indicators.lastSession
                        ? formatGermanDate(patient.indicators.lastSession)
                        : null
                    }
                    empty="keine"
                  />
                  <Indicator
                    title="Nächster Termin"
                    value={
                      patient.indicators.nextAppointment
                        ? formatBerlinDateTime(patient.indicators.nextAppointment)
                        : null
                    }
                    empty="keine"
                  />
                </div>
              </>
            ) : null}
            {tab === 'termine' ? <PatientAppointments patientId={patient.id} /> : null}
            {tab === 'sitzungen' ? <PatientSessions patientId={patient.id} /> : null}
            {tab === 'anamnesen' ? <PatientAnamneses patientId={patient.id} /> : null}
            {tab === 'therapieplaene' ? <PatientTherapyPlans patientId={patient.id} /> : null}
            {tab === 'rezepte' ? <PatientPrescriptions patientId={patient.id} /> : null}
            {tab === 'dokumente' ? (
              <PatientDocuments
                patientId={patient.id}
                patient={patient}
                locked={patient.deletion !== null}
              />
            ) : null}
            {tab === 'einwilligungen' ? (
              <div className="sections">
                <PatientConsents patientId={patient.id} locked={patient.deletion !== null} />
                <PatientPortalAccess patientId={patient.id} />
              </div>
            ) : null}
            {tab === 'aenderungen' ? (
              <>
                <h2>Änderungen</h2>
                <PatientAudit events={patient.audit} />
              </>
            ) : null}
          </div>
        </>
      ) : null}
    </section>
  );
}

function tabOf(value: string | null, hash: string): TabKey {
  if (hash === '#sitzungen') return 'sitzungen';
  return TABS.some((item) => item.key === value) ? (value as TabKey) : 'stammdaten';
}

function PatientAudit({ events }: { events: PatientDetail['audit'] }) {
  const changes = events.filter((event) => event.kind !== 'access');
  const accesses = events.filter((event) => event.kind === 'access');
  if (events.length === 0) return <p className="muted">Noch keine Änderungen.</p>;
  return (
    <>
      {changes.length === 0 ? (
        <p className="muted">Noch keine fachlichen Änderungen.</p>
      ) : (
        <ul className="audit">
          {changes.map((event) => (
            <li key={event.id}>
              <p>
                <strong>{event.actor}</strong>
                <span className="muted"> · {formatGermanTimestamp(event.at)}</span>
              </p>
              {auditLines(event).map((line, index) => (
                <p key={`${event.id}-${index}`}>{line}</p>
              ))}
            </li>
          ))}
        </ul>
      )}
      {accesses.length > 0 ? (
        <details className="audit-access">
          <summary>Aktenzugriffe ({accesses.length})</summary>
          <ul className="audit">
            {accesses.map((event) => (
              <li key={event.id}>
                <p>
                  <strong>{event.actor}</strong>
                  <span className="muted"> · {formatGermanTimestamp(event.at)}</span>
                </p>
                <p>Akte geöffnet</p>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </>
  );
}

function Indicator({
  title,
  value,
  empty,
}: {
  title: string;
  value: string | null;
  empty: string;
}) {
  return (
    <article className="kpi">
      <h3>{title}</h3>
      {value ? <p>{value}</p> : <p className="muted">{empty}</p>}
    </article>
  );
}
