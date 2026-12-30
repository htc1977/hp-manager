import { useEffect, useState } from 'react';
import type { AppointmentRecord, AppointmentWrite, PatientDetail } from '@hp/shared';
import { useNavigate, useSearchParams } from 'react-router';
import { ApiError, api } from '../api';
import { toast } from 'sonner';
import { useReleaseUnsaved } from '../components/unsaved-changes';
import { AppointmentForm } from './AppointmentForm';
import { PageHead, Panel, useCancelTo } from '../components/page-layout';
import { useRecordTrail } from '../patients/record-trail';
import { CREATE_LABELS } from '../components/labels';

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
  const trail = useRecordTrail({
    patientId,
    patientName: patient?.name,
    tab: 'termine',
    list: patient ? undefined : { label: 'Termine', to: '/termine' },
  });
  const cancel = useCancelTo(trail.back);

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
      state: trail.state({ syncWarning: created.syncWarning }),
    });
  }

  return (
    <section className="page">
      <PageHead title={CREATE_LABELS.appointment} back={trail.back} crumbs={trail.crumbs} />
      {error ? <p className="banner error">{error}</p> : null}
      {patientId && !patient && !error ? <p className="muted">Patient wird geladen …</p> : null}
      {!patientId || patient || error ? (
        <Panel title="Termin">
          <AppointmentForm
            key={patient?.id ?? 'neu'}
            initial={{
              ...(patientId ? { patientId } : {}),
              ...(startsAt ? { startsAt } : {}),
            }}
            patientName={patient?.name}
            onCancel={cancel}
            creating
            onSubmit={onSubmit}
          />
        </Panel>
      ) : null}
    </section>
  );
}
