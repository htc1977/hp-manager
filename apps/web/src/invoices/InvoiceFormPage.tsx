import { useEffect, useState } from 'react';
import type { InvoiceDetail, InvoiceSetup, PatientOption } from '@hp/shared';
import { Link, Navigate, useNavigate } from 'react-router';
import { ApiError, api } from '../api';
import { InvoiceForm, type InvoiceDraft } from './InvoiceForm';

export function InvoiceFormPage() {
  const navigate = useNavigate();
  const [setup, setSetup] = useState<InvoiceSetup | null>(null);
  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      api<InvoiceSetup>('/api/invoices/setup', { signal: controller.signal }),
      api<PatientOption[]>('/api/patients/options', { signal: controller.signal }),
    ])
      .then(([loaded, options]) => {
        setSetup(loaded);
        setPatients(options);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Das Formular ist nicht erreichbar.',
        );
      });
    return () => controller.abort();
  }, []);

  async function onSubmit(draft: InvoiceDraft) {
    const created = await api<InvoiceDetail>('/api/invoices', {
      method: 'POST',
      body: JSON.stringify({
        practice: draft.practice,
        patientId: draft.patientId,
        title: draft.title,
        lines: draft.lines.map((line) => ({
          text: line.text,
          quantity: line.quantity,
          unit: line.unit,
          unitPrice: line.unitPrice,
          vat: line.vat,
          sessionNoteId: line.sessionNoteId,
        })),
      }),
    });
    navigate(`/rechnungen/${created.id}`, { replace: true });
  }

  if (setup && !setup.canIssue) return <Navigate to="/rechnungen" replace />;

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <p className="crumb">
            <Link to="/rechnungen">Rechnungen</Link>
          </p>
          <h1>Rechnung erstellen</h1>
        </div>
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {!setup && !error ? <p>Formular wird geladen …</p> : null}
      {setup ? (
        <div className="panel">
          <InvoiceForm
            practice={setup.practice}
            settings={setup.settings}
            patients={patients}
            submitLabel="Ausstellen"
            onSubmit={onSubmit}
          />
        </div>
      ) : null}
    </section>
  );
}
