import { useEffect, useState } from 'react';
import type { PatientDetail, TherapyPlanRecord, TherapyPlanWrite } from '@hp/shared';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError, api } from '../api';
import { toast } from 'sonner';
import { useReleaseUnsaved } from '../components/unsaved-changes';
import { BackButton } from '../components/back-button';
import { patientTabPath } from '../patients/tabs';
import { TherapyForm } from './TherapyForm';

export function TherapyFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const release = useReleaseUnsaved();
  const [patient, setPatient] = useState<{ id: number; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api<PatientDetail>(`/api/patients/${id}`, { signal: controller.signal })
      .then((loaded) => setPatient({ id: loaded.id, name: loaded.name }))
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(caught instanceof ApiError ? caught.message : 'Der Patient ist nicht erreichbar.');
      });
    return () => controller.abort();
  }, [id]);

  async function onSubmit(value: TherapyPlanWrite) {
    const created = await api<TherapyPlanRecord>(`/api/patients/${id}/therapy-plans`, {
      method: 'POST',
      body: JSON.stringify(value),
    });
    release();
    toast.success('Therapieplan angelegt.');
    navigate(`/patienten/${id}/therapieplaene/${created.id}`, { replace: true });
  }

  return (
    <section className="page">
      <header className="page-head">
        <div className="page-title">
          <BackButton fallback={id ? patientTabPath(id, 'therapieplaene') : '/patienten'} />
          <div>
            <p className="crumb">
              <Link to="/patienten">Patienten</Link>
              {patient ? (
                <>
                  {' / '}
                  <Link to={patientTabPath(patient.id, 'therapieplaene')}>{patient.name}</Link>
                </>
              ) : null}
            </p>
            <h1>Therapieplan anlegen</h1>
          </div>
        </div>
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {!patient && !error ? <p className="muted">Patient wird geladen …</p> : null}
      <div className="panel">
        <TherapyForm submitLabel="Anlegen" onSubmit={onSubmit} />
      </div>
    </section>
  );
}
