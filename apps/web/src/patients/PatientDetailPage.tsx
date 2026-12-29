import { useEffect, useState } from 'react';
import type { PatientDetail, PatientWrite } from '@hp/shared';
import { Link, useParams } from 'react-router';
import { ApiError, api } from '../api';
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

export function PatientDetailPage() {
  const { id } = useParams();
  const [patient, setPatient] = useState<PatientDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [formKey, setFormKey] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);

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

  async function onSubmit(value: PatientWrite) {
    await api(`/api/patients/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(value),
    });
    const fresh = await api<PatientDetail>(`/api/patients/${id}`);
    setPatient(fresh);
    setFormKey((current) => current + 1);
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
          <PatientActiveSwitch
            id={patient.id}
            name={patient.name}
            active={patient.active}
            caption="Aktiv"
            disabled={patient.deletion !== null}
            onChanged={() => setReloadKey((current) => current + 1)}
            onError={setError}
          />
        ) : null}
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {loading && !patient ? <p>Patient wird geladen …</p> : null}
      {patient ? (
        <>
          <PatientDeletionPanel
            patientId={patient.id}
            patientName={patient.name}
            deletion={patient.deletion}
            onChanged={() => setReloadKey((current) => current + 1)}
            onError={setError}
          />
          <h2>Stammdaten</h2>
          <div className="panel">
            <PatientForm
              key={formKey}
              initial={patient}
              submitLabel="Speichern"
              readOnly={patient.deletion !== null}
              onSubmit={onSubmit}
            />
          </div>
          <PatientConsents patientId={patient.id} locked={patient.deletion !== null} />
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
          <PatientAppointments patientId={patient.id} />
          <PatientSessions patientId={patient.id} />
          <PatientAnamneses patientId={patient.id} />
          <PatientTherapyPlans patientId={patient.id} />
          <PatientPortalAccess patientId={patient.id} />
          <PatientPrescriptions patientId={patient.id} />
          <PatientDocuments
            patientId={patient.id}
            patient={patient}
            locked={patient.deletion !== null}
          />
          <h2>Änderungen</h2>
          <PatientAudit events={patient.audit} />
        </>
      ) : null}
    </section>
  );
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
