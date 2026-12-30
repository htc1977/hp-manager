import { useEffect, useMemo, useState } from 'react';
import type { InvoiceDetail, InvoiceSetup } from '@hp/shared';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { ApiError, api } from '../api';
import { toast } from 'sonner';
import { useReleaseUnsaved } from '../components/unsaved-changes';
import { InvoiceForm, type InvoiceDraft } from './InvoiceForm';
import { PageHead, Panel, useCancelTo } from '../components/page-layout';
import { routeId, useRecordTrail } from '../patients/record-trail';
import { CREATE_LABELS } from '../components/labels';

export function InvoiceFormPage() {
  const navigate = useNavigate();
  const release = useReleaseUnsaved();
  const [params] = useSearchParams();
  const initialPatientId = Number(params.get('patientId') ?? '');
  const requestedSessions = params.get('sessions') ?? '';
  // Stabil, damit ein erneutes Rendern die vorbelegten Positionen nicht zurücksetzt.
  const initialSessionIds = useMemo(
    () =>
      requestedSessions
        .split(',')
        .map((value) => Number(value))
        .filter((value) => Number.isInteger(value) && value > 0),
    [requestedSessions],
  );
  const [setup, setSetup] = useState<InvoiceSetup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [patientName, setPatientName] = useState<string | null>(null);
  const trail = useRecordTrail({
    patientId: routeId(params.get('patientId')),
    patientName,
    tab: 'rechnungen',
    list: patientName ? undefined : { label: 'Rechnungen', to: '/rechnungen' },
  });
  const cancel = useCancelTo(trail.back);

  useEffect(() => {
    const controller = new AbortController();
    api<InvoiceSetup>('/api/invoices/setup', { signal: controller.signal })
      .then(setSetup)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Das Formular ist nicht erreichbar.',
        );
      });
    return () => controller.abort();
  }, []);

  async function onSubmit(draft: InvoiceDraft, send: boolean) {
    const created = await api<InvoiceDetail>('/api/invoices', {
      method: 'POST',
      body: JSON.stringify({ ...invoiceBody(draft), send }),
    });
    release();
    toast.success(
      `Rechnung ${created.number} ${send ? 'ausgestellt und gesendet' : 'ausgestellt'}.`,
    );
    navigate(`/rechnungen/${created.id}`, { replace: true, state: trail.state() });
  }

  if (setup && !setup.canIssue) return <Navigate to="/rechnungen" replace />;

  return (
    <section className="page">
      <PageHead title={CREATE_LABELS.invoice} back={trail.back} crumbs={trail.crumbs} />
      {error ? <p className="banner error">{error}</p> : null}
      {!setup && !error ? <p>Formular wird geladen …</p> : null}
      {setup ? (
        <Panel title="Rechnung">
          <InvoiceForm
            practice={setup.practice}
            settings={setup.settings}
            onCancel={cancel}
            onPatientLoaded={(patient) => setPatientName(patient.name)}
            initialPatientId={
              Number.isInteger(initialPatientId) && initialPatientId > 0 ? initialPatientId : null
            }
            initialSessionIds={initialSessionIds}
            onSubmit={onSubmit}
            previewBody={invoiceBody}
          />
        </Panel>
      ) : null}
    </section>
  );
}

function invoiceBody(draft: InvoiceDraft) {
  return {
    patientId: draft.patientId,
    title: draft.title,
    lines: draft.lines.map((line) => ({
      text: line.text,
      quantity: line.quantity,
      unit: line.unit,
      unitPrice: line.unitPrice,
      vat: line.vat,
      sessionNoteId: line.sessionNoteId,
      billingMode: line.billingMode,
      durationMinutes: line.durationMinutes,
    })),
  };
}
