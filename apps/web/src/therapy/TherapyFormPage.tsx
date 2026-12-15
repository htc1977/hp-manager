import { useEffect, useState } from 'react';
import type { PatientDetail, TherapyPlanRecord, TherapyPlanWrite } from '@hp/shared';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError, api } from '../api';
import { TherapyForm } from './TherapyForm';

export function TherapyFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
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
    navigate(`/patienten/${id}/therapieplaene/${created.id}`, { replace: true });
  }

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <p className="crumb">
            <Link to="/patienten">Patienten</Link>
            {patient ? (
              <>
                {' / '}
                <Link to={`/patienten/${patient.id}`}>{patient.name}</Link>
              </>
            ) : null}
          </p>
          <h1>Therapieplan anlegen</h1>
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
