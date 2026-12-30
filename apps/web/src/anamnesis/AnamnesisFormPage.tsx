import { useEffect, useState } from 'react';
import type { AnamnesisRecord, AnamnesisTemplateOption, PatientDetail } from '@hp/shared';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError, api } from '../api';
import { BackButton } from '../components/back-button';
import { patientTabPath } from '../patients/tabs';
import { AnamnesisForm } from './AnamnesisForm';

export function AnamnesisFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [patient, setPatient] = useState<{ id: number; name: string } | null>(null);
  const [templates, setTemplates] = useState<AnamnesisTemplateOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      api<PatientDetail>(`/api/patients/${id}`, { signal: controller.signal }),
      api<AnamnesisTemplateOption[]>('/api/anamnesis-templates/options', {
        signal: controller.signal,
      }),
    ])
      .then(([loadedPatient, loadedTemplates]) => {
        setPatient({ id: loadedPatient.id, name: loadedPatient.name });
        setTemplates(loadedTemplates);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Die Anamnese ist nicht erreichbar.',
        );
      });
    return () => controller.abort();
  }, [id]);

  async function onSubmit(value: {
    templateId: number;
    date: string;
    answers: AnamnesisRecord['answers'];
  }) {
    const created = await api<AnamnesisRecord>(`/api/patients/${id}/anamneses`, {
      method: 'POST',
      body: JSON.stringify(value),
    });
    navigate(`/patienten/${id}/anamnesen/${created.id}`, { replace: true });
  }

  return (
    <section className="page">
      <header className="page-head">
        <div className="page-title">
          <BackButton fallback={id ? patientTabPath(id, 'anamnesen') : '/patienten'} />
          <div>
            <p className="crumb">
              <Link to="/patienten">Patienten</Link>
              {patient ? (
                <>
                  {' / '}
                  <Link to={patientTabPath(patient.id, 'anamnesen')}>{patient.name}</Link>
                </>
              ) : null}
            </p>
            <h1>Anamnese ausfüllen</h1>
          </div>
        </div>
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {!patient || !templates ? <p className="muted">Wird geladen …</p> : null}
      {patient && templates ? (
        <div className="panel">
          <AnamnesisForm templates={templates} submitLabel="Speichern" onSubmit={onSubmit} />
        </div>
      ) : null}
    </section>
  );
}
