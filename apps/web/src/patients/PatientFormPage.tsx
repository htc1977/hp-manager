import type { PatientRecord, PatientWrite } from '@hp/shared';
import { useNavigate } from 'react-router';
import { api } from '../api';
import { toast } from 'sonner';
import { useReleaseUnsaved } from '../components/unsaved-changes';
import { PatientForm } from './PatientForm';
import { CREATE_LABELS } from '../components/labels';
import { PageHead, Panel, useCancelTo } from '../components/page-layout';

export function PatientFormPage() {
  const navigate = useNavigate();
  const release = useReleaseUnsaved();
  const cancel = useCancelTo('/patienten');

  async function onSubmit(value: PatientWrite) {
    const created = await api<PatientRecord>('/api/patients', {
      method: 'POST',
      body: JSON.stringify(value),
    });
    release();
    toast.success('Patient angelegt.');
    navigate(`/patienten/${created.id}`, { replace: true });
  }

  return (
    <section className="page">
      <PageHead
        title={CREATE_LABELS.patient}
        back="/patienten"
        crumbs={[{ label: 'Patienten', to: '/patienten' }]}
      />
      <Panel title="Stammdaten">
        <PatientForm onSubmit={onSubmit} onCancel={cancel} />
      </Panel>
    </section>
  );
}
