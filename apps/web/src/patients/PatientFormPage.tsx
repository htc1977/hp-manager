import type { PatientRecord, PatientWrite } from '@hp/shared';
import { Link, useNavigate } from 'react-router';
import { api } from '../api';
import { BackButton } from '../components/back-button';
import { PatientForm } from './PatientForm';

export function PatientFormPage() {
  const navigate = useNavigate();

  async function onSubmit(value: PatientWrite) {
    const created = await api<PatientRecord>('/api/patients', {
      method: 'POST',
      body: JSON.stringify(value),
    });
    navigate(`/patienten/${created.id}`, { replace: true });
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
            <h1>Patient anlegen</h1>
          </div>
        </div>
      </header>
      <div className="panel">
        <PatientForm submitLabel="Anlegen" onSubmit={onSubmit} />
      </div>
    </section>
  );
}
