import { useEffect, useState } from 'react';
import type { PatientDetail, TherapyPlanRecord, TherapyPlanWrite } from '@hp/shared';
import { useNavigate, useParams } from 'react-router';
import { ApiError, api } from '../api';
import { toast } from 'sonner';
import { useReleaseUnsaved } from '../components/unsaved-changes';
import { TherapyForm } from './TherapyForm';
import { PageHead, Panel, useCancelTo } from '../components/page-layout';
import { routeId, useRecordTrail } from '../patients/record-trail';
import { CREATE_LABELS } from '../components/labels';

export function TherapyFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const release = useReleaseUnsaved();
  const [patient, setPatient] = useState<{ id: number; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const trail = useRecordTrail({
    patientId: routeId(id),
    patientName: patient?.name,
    tab: 'therapieplaene',
  });
  const cancel = useCancelTo(trail.back);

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
    navigate(`/patienten/${id}/therapieplaene/${created.id}`, {
      replace: true,
      state: trail.state(),
    });
  }

  return (
    <section className="page">
      <PageHead title={CREATE_LABELS.therapy} back={trail.back} crumbs={trail.crumbs} />
      {error ? <p className="banner error">{error}</p> : null}
      {!patient && !error ? <p className="muted">Patient wird geladen …</p> : null}
      <Panel title="Therapieplan">
        <TherapyForm onSubmit={onSubmit} onCancel={cancel} />
      </Panel>
    </section>
  );
}
