import { useEffect, useState, type FormEvent } from 'react';
import type { BillableSession, InvoicePractice, InvoiceSettings, PatientOption } from '@hp/shared';
import { ApiError, api } from '../api';
import { Switch } from '../components/switch';

export type DraftLine = {
  key: string;
  text: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  vat: boolean;
  sessionNoteId: number | null;
};

export type InvoiceDraft = {
  practice: InvoicePractice;
  patientId: number;
  title: string;
  lines: DraftLine[];
};

let lineKey = 0;
function nextKey(): string {
  lineKey += 1;
  return `line-${lineKey}`;
}

export function emptyLine(): DraftLine {
  return {
    key: nextKey(),
    text: '',
    quantity: '1',
    unit: 'Stück',
    unitPrice: '',
    vat: false,
    sessionNoteId: null,
  };
}

export function InvoiceForm({
  practice,
  settings,
  patients,
  submitLabel,
  onSubmit,
}: {
  practice: InvoicePractice;
  settings: InvoiceSettings;
  patients: PatientOption[];
  submitLabel: string;
  onSubmit: (draft: InvoiceDraft) => Promise<void>;
}) {
  const [issuer, setIssuer] = useState({ ...practice, name: '' });
  const [patientId, setPatientId] = useState<number | ''>('');
  const [title, setTitle] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([emptyLine()]);
  const [sessions, setSessions] = useState<BillableSession[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const vatLocked = settings.smallBusiness || !settings.allowPositionVat;

  useEffect(() => {
    if (patientId === '') {
      setSessions([]);
      return;
    }
    const controller = new AbortController();
    api<BillableSession[]>(`/api/invoices/billable-sessions?patientId=${patientId}`, {
      signal: controller.signal,
    })
      .then(setSessions)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setSessions([]);
      });
    return () => controller.abort();
  }, [patientId]);

  function updateLine(key: string, patch: Partial<DraftLine>) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  function addSession(session: BillableSession) {
    if (lines.some((line) => line.sessionNoteId === session.id)) return;
    setLines((current) => [
      ...current.filter((line) => line.text.trim() !== '' || line.unitPrice.trim() !== ''),
      {
        key: nextKey(),
        text: session.text,
        quantity: session.quantity,
        unit: session.unit,
        unitPrice: '',
        vat: false,
        sessionNoteId: session.id,
      },
    ]);
  }

  async function onFormSubmit(event: FormEvent) {
    event.preventDefault();
    if (patientId === '') {
      setError('Der Patient fehlt.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSubmit({
        practice: issuer,
        patientId,
        title,
        lines: lines.map((line) => ({ ...line, vat: vatLocked ? false : line.vat })),
      });
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Die Rechnung wurde nicht ausgestellt.',
      );
    } finally {
      setSaving(false);
    }
  }

  const taken = new Set(
    lines.flatMap((line) => (line.sessionNoteId === null ? [] : [line.sessionNoteId])),
  );
  const available = sessions.filter((session) => !taken.has(session.id));

  return (
    <form onSubmit={onFormSubmit}>
      {error ? <p className="banner error">{error}</p> : null}
      <h2>Praxis</h2>
      <div className="form-grid flat">
        <label className="span-2">
          Name
          <input
            value={issuer.name}
            onChange={(event) => setIssuer({ ...issuer, name: event.target.value })}
            required
          />
        </label>
        <label>
          Straße
          <input
            value={issuer.street}
            onChange={(event) => setIssuer({ ...issuer, street: event.target.value })}
            required
          />
        </label>
        <label>
          PLZ
          <input
            value={issuer.postalCode}
            onChange={(event) => setIssuer({ ...issuer, postalCode: event.target.value })}
            required
          />
        </label>
        <label>
          Ort
          <input
            value={issuer.city}
            onChange={(event) => setIssuer({ ...issuer, city: event.target.value })}
            required
          />
        </label>
        <label>
          E-Mail
          <input
            type="email"
            value={issuer.email}
            onChange={(event) => setIssuer({ ...issuer, email: event.target.value })}
          />
        </label>
        <label>
          Telefon
          <input
            value={issuer.phone}
            onChange={(event) => setIssuer({ ...issuer, phone: event.target.value })}
          />
        </label>
      </div>
      <h2>Rechnung</h2>
      <div className="form-grid flat">
        <label className="span-2">
          Patient
          <select
            value={patientId}
            onChange={(event) => {
              const value = event.target.value;
              setPatientId(value === '' ? '' : Number(value));
              setLines([emptyLine()]);
            }}
            required
          >
            <option value="">Bitte wählen</option>
            {patients.map((patient) => (
              <option key={patient.id} value={patient.id}>
                {patient.name}
              </option>
            ))}
          </select>
        </label>
        <label className="span-2">
          Titel
          <input value={title} onChange={(event) => setTitle(event.target.value)} required />
        </label>
      </div>
      {patientId !== '' ? (
        <div className="field-stack">
          <p className="muted">Nicht abgerechnete Sitzungen dieses Patienten.</p>
          {available.length === 0 ? <p className="muted">Keine Sitzung zur Übernahme.</p> : null}
          {available.map((session) => (
            <button
              key={session.id}
              type="button"
              className="button ghost"
              onClick={() => addSession(session)}
            >
              Sitzung vom {session.date} übernehmen ({session.durationMinutes} Min.)
            </button>
          ))}
        </div>
      ) : null}
      <h2>Positionen</h2>
      <div className="field-stack">
        {lines.map((line, index) => (
          <article key={line.key} className="field-card">
            <div className="field-card-head">
              <strong>Position {index + 1}</strong>
              {lines.length > 1 ? (
                <button
                  type="button"
                  className="button ghost"
                  onClick={() =>
                    setLines((current) => current.filter((item) => item.key !== line.key))
                  }
                >
                  Entfernen
                </button>
              ) : null}
            </div>
            <div className="form-grid flat">
              <label className="span-2">
                Text
                <textarea
                  value={line.text}
                  onChange={(event) => updateLine(line.key, { text: event.target.value })}
                  required
                  rows={3}
                />
              </label>
              <label>
                Menge
                <input
                  value={line.quantity}
                  onChange={(event) => updateLine(line.key, { quantity: event.target.value })}
                  required
                  readOnly={line.sessionNoteId !== null}
                />
              </label>
              <label>
                Einheit
                <input
                  value={line.unit}
                  onChange={(event) => updateLine(line.key, { unit: event.target.value })}
                  required
                  readOnly={line.sessionNoteId !== null}
                />
              </label>
              <label>
                Einzelpreis netto
                <input
                  value={line.unitPrice}
                  onChange={(event) => updateLine(line.key, { unitPrice: event.target.value })}
                  inputMode="decimal"
                  required
                />
              </label>
              <div>
                <Switch
                  checked={!vatLocked && line.vat}
                  disabled={vatLocked}
                  label={
                    vatLocked
                      ? 'MwSt. ist in den Einstellungen aus'
                      : line.vat
                        ? 'MwSt. 19 % ausschalten'
                        : 'MwSt. 19 % einschalten'
                  }
                  onChange={(vat) => updateLine(line.key, { vat })}
                />
                <p className="muted">
                  {!vatLocked && line.vat ? '19 % MwSt.' : 'umsatzsteuerfrei'}
                </p>
              </div>
            </div>
          </article>
        ))}
      </div>
      <p>
        <button
          type="button"
          className="button ghost"
          onClick={() => setLines((current) => [...current, emptyLine()])}
        >
          Position hinzufügen
        </button>
      </p>
      <button className="button" type="submit" disabled={saving}>
        {saving ? 'Wird ausgestellt …' : submitLabel}
      </button>
    </form>
  );
}
