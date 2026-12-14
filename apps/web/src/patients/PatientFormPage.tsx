import type { PatientRecord, PatientWrite } from '@hp/shared';
import { Link, useNavigate } from 'react-router';
import { api } from '../api';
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
        <div>
          <p className="crumb">
            <Link to="/patienten">Patienten</Link>
          </p>
          <h1>Patient anlegen</h1>
        </div>
      </header>
      <div className="panel">
        <PatientForm submitLabel="Anlegen" onSubmit={onSubmit} />
      </div>
    </section>
  );
}
