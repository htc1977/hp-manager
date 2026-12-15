import type { AppointmentRecord, AppointmentWrite } from '@hp/shared';
import { Link, useNavigate } from 'react-router';
import { api } from '../api';
import { AppointmentForm } from './AppointmentForm';

export function AppointmentFormPage() {
  const navigate = useNavigate();

  async function onSubmit(value: AppointmentWrite) {
    const created = await api<AppointmentRecord>('/api/appointments', {
      method: 'POST',
      body: JSON.stringify(value),
    });
    navigate(`/termine/${created.id}`, {
      replace: true,
      state: { syncWarning: created.syncWarning },
    });
  }

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <p className="crumb">
            <Link to="/termine">Termine</Link>
          </p>
          <h1>Neuer Termin</h1>
        </div>
      </header>
      <div className="panel">
        <AppointmentForm submitLabel="Anlegen" onSubmit={onSubmit} />
      </div>
    </section>
  );
}
