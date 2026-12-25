import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  canAdminister,
  type BillableSession,
  type InvoicePractice,
  type InvoiceSettings,
  type PatientOption,
} from '@hp/shared';
import { Link } from 'react-router';
import { ApiError, api } from '../api';
import { useAuth } from '../auth/auth-context';
import { useConfirm } from '../components/confirm-dialog';
import { Switch } from '../components/switch';
import { formatGermanDate } from '../patients/format';
import { formatMoney } from './format';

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
  const confirm = useConfirm();
  const { user } = useAuth();
  const admin = user ? canAdminister(user.role) : false;
  const [patientId, setPatientId] = useState<number | ''>('');
  const [title, setTitle] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([emptyLine()]);
  const [sessions, setSessions] = useState<BillableSession[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const vatLocked = settings.smallBusiness || !settings.allowPositionVat;
  const practiceReady = practiceReadyOf(practice);
  const totals = useMemo(() => draftTotals(lines, vatLocked), [lines, vatLocked]);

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
    if (!practiceReady) {
      setError('Die Praxisdaten fehlen. Bitte unter Administration pflegen.');
      return;
    }
    const accepted = await confirm({
      title: 'Rechnung ausstellen?',
      description: `Die Rechnung wird mit ${formatMoney(totals.gross)} ausgestellt und versendet.`,
      confirmLabel: 'Ausstellen',
    });
    if (!accepted) return;
    setSaving(true);
    setError(null);
    try {
      await onSubmit({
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
    <form className="invoice-form" onSubmit={onFormSubmit}>
      {error ? <p className="banner error">{error}</p> : null}
      {!practiceReady ? (
        <p className="banner error">
          Die Praxisdaten sind unvollständig.
          {admin ? (
            <>
              {' '}
              <Link to="/administration/praxis">Praxisdaten pflegen</Link>
            </>
          ) : (
            ' Bitte die Administration um die Pflege bitten.'
          )}
        </p>
      ) : (
        <p className="muted invoice-practice">
          Aussteller: {practice.name}, {practice.street}, {practice.postalCode} {practice.city}
        </p>
      )}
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
              Sitzung vom {formatGermanDate(session.date)} übernehmen ({session.durationMinutes}{' '}
              Min.)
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
      <dl className="invoice-totals">
        {totals.exempt !== '0.00' ? (
          <div>
            <dt>Netto steuerfrei</dt>
            <dd>{formatMoney(totals.exempt)}</dd>
          </div>
        ) : null}
        {totals.taxable !== '0.00' ? (
          <>
            <div>
              <dt>Netto 19 %</dt>
              <dd>{formatMoney(totals.taxable)}</dd>
            </div>
            <div>
              <dt>Umsatzsteuer 19 %</dt>
              <dd>{formatMoney(totals.vat)}</dd>
            </div>
          </>
        ) : null}
        <div className="is-total">
          <dt>Gesamtbetrag</dt>
          <dd>{formatMoney(totals.gross)}</dd>
        </div>
      </dl>
      <div className="form-actions">
        <button className="button" type="submit" disabled={saving || !practiceReady}>
          {saving ? 'Wird ausgestellt …' : submitLabel}
        </button>
      </div>
    </form>
  );
}

function practiceReadyOf(practice: InvoicePractice): boolean {
  const name = practice.name.trim();
  return (
    name.length > 0 &&
    name !== 'Praxis' &&
    practice.street.trim().length > 0 &&
    practice.postalCode.trim().length > 0 &&
    practice.city.trim().length > 0
  );
}

function parseDecimal(value: string): number | null {
  const compact = value.trim().replace(/\s+/g, '');
  if (!compact) return null;
  let normalized = compact;
  if (compact.includes(',') && compact.includes('.')) {
    if (!/^\d{1,3}(\.\d{3})+,\d{1,3}$/.test(compact)) return null;
    normalized = compact.replace(/\./g, '').replace(',', '.');
  } else {
    normalized = compact.replace(',', '.');
  }
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function draftTotals(lines: DraftLine[], vatLocked: boolean) {
  let exempt = 0;
  let taxable = 0;
  for (const line of lines) {
    const quantity = parseDecimal(line.quantity);
    const price = parseDecimal(line.unitPrice);
    if (quantity === null || price === null) continue;
    const net = quantity * price;
    if (!vatLocked && line.vat) taxable += net;
    else exempt += net;
  }
  const vat = Math.round(taxable * 19) / 100;
  const money = (value: number) => value.toFixed(2);
  return {
    exempt: money(exempt),
    taxable: money(taxable),
    vat: money(vat),
    gross: money(exempt + taxable + vat),
  };
}
