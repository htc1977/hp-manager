import { useEffect, useState } from 'react';
import type { AppointmentRecord, AppointmentWrite, PatientDetail } from '@hp/shared';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ApiError, api } from '../api';
import { toast } from 'sonner';
import { useReleaseUnsaved } from '../components/unsaved-changes';
import { BackButton } from '../components/back-button';
import { patientTabPath } from '../patients/tabs';
import { AppointmentForm } from './AppointmentForm';

export function AppointmentFormPage() {
  const navigate = useNavigate();
  const release = useReleaseUnsaved();
  const [params] = useSearchParams();
  const requested = params.get('patientId');
  const patientId = requested && /^[1-9]\d*$/.test(requested) ? Number(requested) : null;
  const start = params.get('start')?.trim() ?? '';
  const startsAt = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(start) ? start : '';
  const [patient, setPatient] = useState<{ id: number; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!patientId) {
      setPatient(null);
      return;
    }
    const controller = new AbortController();
    api<PatientDetail>(`/api/patients/${patientId}`, { signal: controller.signal })
      .then((detail) => setPatient({ id: detail.id, name: detail.name }))
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(caught instanceof ApiError ? caught.message : 'Der Patient ist nicht erreichbar.');
      });
    return () => controller.abort();
  }, [patientId]);

  async function onSubmit(value: AppointmentWrite) {
    const created = await api<AppointmentRecord>('/api/appointments', {
      method: 'POST',
      body: JSON.stringify(value),
    });
    release();
    toast.success('Termin angelegt.');
    navigate(`/termine/${created.id}`, {
      replace: true,
      state: { syncWarning: created.syncWarning },
    });
  }

  return (
    <section className="page">
      <header className="page-head">
        <div className="page-title">
          <BackButton fallback={patient ? patientTabPath(patient.id, 'termine') : '/termine'} />
          <div>
            <p className="crumb">
              {patient ? (
                <>
                  <Link to="/patienten">Patienten</Link>
                  {' / '}
                  <Link to={patientTabPath(patient.id, 'termine')}>{patient.name}</Link>
                </>
              ) : (
                <Link to="/termine">Termine</Link>
              )}
            </p>
            <h1>Neuer Termin</h1>
          </div>
        </div>
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {patientId && !patient && !error ? <p className="muted">Patient wird geladen …</p> : null}
      {!patientId || patient || error ? (
        <div className="panel">
          <AppointmentForm
            key={patient?.id ?? 'neu'}
            initial={{
              ...(patientId ? { patientId } : {}),
              ...(startsAt ? { startsAt } : {}),
            }}
            patientName={patient?.name}
            submitLabel="Anlegen"
            creating
            onSubmit={onSubmit}
          />
        </div>
      ) : null}
    </section>
  );
}
