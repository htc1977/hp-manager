import { useEffect, useMemo, useState } from 'react';
import type { InvoiceDetail, InvoiceSetup } from '@hp/shared';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { ApiError, api } from '../api';
import { toast } from 'sonner';
import { useReleaseUnsaved } from '../components/unsaved-changes';
import { BackButton } from '../components/back-button';
import { InvoiceForm, type InvoiceDraft } from './InvoiceForm';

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
    navigate(`/rechnungen/${created.id}`, { replace: true });
  }

  if (setup && !setup.canIssue) return <Navigate to="/rechnungen" replace />;

  return (
    <section className="page">
      <header className="page-head">
        <div className="page-title">
          <BackButton fallback="/rechnungen" />
          <div>
            <p className="crumb">
              <Link to="/rechnungen">Rechnungen</Link>
            </p>
            <h1>Rechnung erstellen</h1>
          </div>
        </div>
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {!setup && !error ? <p>Formular wird geladen …</p> : null}
      {setup ? (
        <div className="panel">
          <InvoiceForm
            practice={setup.practice}
            settings={setup.settings}
            submitLabel="Ausstellen"
            initialPatientId={
              Number.isInteger(initialPatientId) && initialPatientId > 0 ? initialPatientId : null
            }
            initialSessionIds={initialSessionIds}
            onSubmit={onSubmit}
            previewBody={invoiceBody}
          />
        </div>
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
