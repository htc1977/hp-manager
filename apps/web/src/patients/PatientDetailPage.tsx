import { useEffect, useState, type KeyboardEvent } from 'react';
import type { PatientDetail, PatientWrite } from '@hp/shared';
import { Link, useParams, useSearchParams } from 'react-router';
import { ApiError, api } from '../api';
import { toast } from 'sonner';
import { BackButton } from '../components/back-button';
import { PatientAppointments } from '../appointments/PatientAppointments';
import { PatientInvoices } from '../invoices/PatientInvoices';
import { PatientAudit } from './PatientAudit';
import { PatientOverview } from './PatientOverview';
import { PatientDocuments } from './PatientDocuments';
import { PatientPrescriptions } from './PatientPrescriptions';
import { PatientPortalAccess } from './PatientPortalAccess';
import { PatientActiveSwitch } from './PatientActiveSwitch';
import { PatientTabBar } from './PatientTabBar';
import { PatientAnamneses } from '../anamnesis/PatientAnamneses';
import { PatientSessions } from '../sessions/PatientSessions';
import { PatientTherapyPlans } from '../therapy/PatientTherapyPlans';
import { PatientConsents } from '../privacy/PatientConsents';
import { PatientDeletionPanel } from '../privacy/PatientDeletion';
import { PATIENT_TABS as TABS, tabOf, type PatientTab as TabKey } from './tabs';

export function PatientDetailPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const [patient, setPatient] = useState<PatientDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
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
          <PatientTabBar active={tab} onSelect={selectTab} onKeyDown={onTabKey} />
          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
            {tab === 'stammdaten' ? (
              <PatientOverview key={patient.id} patient={patient} onSubmit={onSubmit} />
            ) : null}
            {tab === 'termine' ? <PatientAppointments patientId={patient.id} /> : null}
            {tab === 'sitzungen' ? <PatientSessions patientId={patient.id} /> : null}
            {tab === 'rechnungen' ? <PatientInvoices patient={patient} /> : null}
            {tab === 'anamnesen' ? <PatientAnamneses patientId={patient.id} /> : null}
            {tab === 'therapieplaene' ? <PatientTherapyPlans patientId={patient.id} /> : null}
            {tab === 'rezepte' ? (
              <PatientPrescriptions patientId={patient.id} locked={patient.deletion !== null} />
            ) : null}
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
                <PatientDeletionPanel
                  patientId={patient.id}
                  patientName={patient.name}
                  deletion={patient.deletion}
                  onChanged={() => setReloadKey((current) => current + 1)}
                  onError={setError}
                />
              </div>
            ) : null}
            {tab === 'aenderungen' ? <PatientAudit events={patient.audit} /> : null}
          </div>
        </>
      ) : null}
    </section>
  );
}
