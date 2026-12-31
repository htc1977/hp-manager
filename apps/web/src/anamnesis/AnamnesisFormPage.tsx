import { useEffect, useState } from 'react';
import type { AnamnesisRecord, AnamnesisTemplateOption, PatientDetail } from '@hp/shared';
import { useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { useReleaseUnsaved } from '../components/unsaved-changes';
import { AnamnesisForm } from './AnamnesisForm';
import { PageHead, Panel, useCancelTo } from '../components/page-layout';
import { routeId, useRecordTrail } from '../patients/record-trail';
import { CREATE_LABELS } from '../components/labels';

export function AnamnesisFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const release = useReleaseUnsaved();
  const [patient, setPatient] = useState<{ id: number; name: string } | null>(null);
  const [templates, setTemplates] = useState<AnamnesisTemplateOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const trail = useRecordTrail({
    patientId: routeId(id),
    patientName: patient?.name,
    tab: 'anamnesen',
  });
  const cancel = useCancelTo(trail.back);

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
    release();
    toast.success('Anamnese angelegt.');
    navigate(`/patienten/${id}/anamnesen/${created.id}`, { replace: true, state: trail.state() });
  }

  return (
    <section className="page">
      <PageHead title={CREATE_LABELS.anamnesis} back={trail.back} crumbs={trail.crumbs} />
      {error ? <p className="banner error">{error}</p> : null}
      {!patient || !templates ? <p className="muted">Wird geladen …</p> : null}
      {patient && templates ? (
        <Panel title="Anamnese">
          <AnamnesisForm templates={templates} onSubmit={onSubmit} onCancel={cancel} />
        </Panel>
      ) : null}
    </section>
  );
}
