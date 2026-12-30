import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  INVOICE_LINE_TEXT_MAX,
  canAdminister,
  displayHoursDe,
  hoursQuantity,
  invoiceRecipient,
  timeLineNetCents,
  type BillableSession,
  type InvoicePractice,
  type InvoiceSettings,
  type PatientOption,
} from '@hp/shared';
import { Link } from 'react-router';
import { ApiError, api } from '../api';
import { useFormGuard } from '../components/unsaved-changes';
import { useAuth } from '../auth/auth-context';
import { DangerAction } from '../components/danger-action';
import { Switch } from '../components/switch';
import { PdfPreview } from '../documents/PdfPreview';
import { formatGermanDate } from '../patients/format';
import { PatientFilter, type PatientChoice } from '../sessions/PatientFilter';
import { MarkdownEditor } from '../editor/MarkdownEditor';
import { formatMoney } from './format';
import { InvoiceIssueDialog } from './InvoiceIssueDialog';
import {
  isUntouchedLine,
  lineTextError,
  priceUnit,
  removeLineDescription,
  roundingHint,
} from './line-text';
import { FieldLabel, ValidatedForm, FieldProxy, UnitInput } from '../components/validated-form';
import { CHOICE_MESSAGE } from '../components/validation';
import { FormActions } from '../components/page-layout';

export type DraftLine = {
  key: string;
  text: string;
  /** Vorschlag aus der Sitzung. */
  proposal?: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  vat: boolean;
  sessionNoteId: number | null;
  billingMode: 'flat' | 'time' | null;
  durationMinutes: number | null;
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
    billingMode: null,
    durationMinutes: null,
  };
}

export function InvoiceForm({
  practice,
  settings,
  onCancel,
  onPatientLoaded,
  initialPatientId,
  initialSessionIds,
  onSubmit,
  previewBody,
}: {
  practice: InvoicePractice;
  settings: InvoiceSettings;
  onCancel: () => void;
  onPatientLoaded?: (patient: PatientChoice) => void;
  initialPatientId?: number | null;
  initialSessionIds?: number[];
  onSubmit: (draft: InvoiceDraft, send: boolean) => Promise<void>;
  previewBody: (draft: InvoiceDraft) => object;
}) {
  const { user } = useAuth();
  const admin = user ? canAdminister(user.role) : false;
  const [patient, setPatient] = useState<PatientChoice | null>(null);
  const patientId = patient?.id ?? '';
  const [title, setTitle] = useState('');
  const [lines, setLines] = useState<DraftLine[]>(() => [emptyLine()]);
  const [sessions, setSessions] = useState<BillableSession[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState<{ recipient: string | null } | null>(null);
  const vatLocked = settings.smallBusiness || !settings.allowPositionVat;
  const practiceReady = practiceReadyOf(practice);
  const totals = useMemo(() => draftTotals(lines, vatLocked), [lines, vatLocked]);
  const guard = useFormGuard(
    { patient, title, lines: lines.map((line) => ({ ...line, key: '' })) },
    (saved) => {
      setPatient(saved.patient);
      setTitle(saved.title);
      setLines(saved.lines.map((line) => ({ ...line, key: nextKey() })));
      setSelected([]);
    },
  );
  const { adoptDefaults } = guard;

  useEffect(() => {
    if (!initialPatientId) return;
    api<PatientChoice>(`/api/patients/${initialPatientId}`)
      .then((row) => {
        const choice = { id: row.id, name: row.name };
        setPatient(choice);
        onPatientLoaded?.(choice);
        adoptDefaults({ patient: choice });
      })
      .catch(() => undefined);
  }, [initialPatientId]);

  useEffect(() => {
    if (patientId === '') {
      setSessions([]);
      return;
    }
    const controller = new AbortController();
    api<BillableSession[]>(`/api/invoices/billable-sessions?patientId=${patientId}`, {
      signal: controller.signal,
    })
      .then((rows) => {
        setSessions(rows);
        if (initialSessionIds && initialSessionIds.length > 0) {
          const wanted = rows.filter((row) => initialSessionIds.includes(row.id));
          if (wanted.length > 0) {
            const preset = wanted.map((session) => sessionLine(session, settings));
            setLines(preset);
            adoptDefaults({ lines: preset.map((line) => ({ ...line, key: '' })) });
          }
        }
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setSessions([]);
      });
    return () => controller.abort();
  }, [patientId, initialSessionIds, settings]);

  function updateLine(key: string, patch: Partial<DraftLine>) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  function addSessions(chosen: BillableSession[]) {
    setLines((current) => {
      const taken = new Set(
        current.flatMap((line) => (line.sessionNoteId === null ? [] : [line.sessionNoteId])),
      );
      const next = chosen
        .filter((session) => !taken.has(session.id))
        .map((session) => sessionLine(session, settings));
      const kept = current.filter(
        (line) => line.text.trim() !== '' || line.unitPrice.trim() !== '',
      );
      return [...kept, ...next];
    });
    setSelected([]);
  }

  function changeMode(line: DraftLine, mode: 'flat' | 'time') {
    if (line.durationMinutes === null) return;
    const next = sessionDraft(mode, line.durationMinutes);
    updateLine(line.key, {
      billingMode: mode,
      quantity: mode === 'time' ? displayHoursDe(next.quantity) : next.quantity,
      unit: next.unit,
      unitPrice: defaultPrice(mode, settings),
    });
  }

  function draftOf(id: number): InvoiceDraft {
    return {
      patientId: id,
      title,
      lines: lines.map((line) => ({
        ...line,
        quantity:
          line.billingMode === 'time' && line.durationMinutes !== null
            ? hoursQuantity(line.durationMinutes)
            : line.quantity,
        vat: vatLocked ? false : line.vat,
      })),
    };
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
    setError(null);
    if (lineTextError(lines)) {
      setChecked(true);
      return;
    }
    setSaving(true);
    try {
      // Die Auswahlliste liefert die aktuelle Adresse, ohne einen Aktenzugriff zu protokollieren.
      const options = await api<PatientOption[]>('/api/patients/options');
      const current = options.find((option) => option.id === patientId);
      if (!current) {
        setError('Für eine Rechnung muss der Patient aktiv sein.');
        return;
      }
      setConfirming({ recipient: invoiceRecipient(current.email) });
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Die E-Mail-Adresse des Patienten ist nicht erreichbar.',
      );
    } finally {
      setSaving(false);
    }
  }

  async function issue(id: number, send: boolean) {
    await onSubmit(draftOf(id), send);
    guard.markSaved();
    setConfirming(null);
  }

  const textError = checked ? lineTextError(lines) : null;
  const taken = new Set(
    lines.flatMap((line) => (line.sessionNoteId === null ? [] : [line.sessionNoteId])),
  );
  const available = sessions.filter((session) => !taken.has(session.id));

  return (
    <ValidatedForm className="invoice-form" onSubmit={onFormSubmit}>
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
      <div className="form-grid flat even">
        <div data-field="">
          <FieldProxy error={patientId === '' ? CHOICE_MESSAGE : null} />
          <PatientFilter
            required
            selected={patient}
            activeOnly
            changeLabel="Patient wechseln"
            onSelect={(next) => {
              setPatient(next);
              setLines([emptyLine()]);
              setSelected([]);
            }}
          />
        </div>
        <label>
          <FieldLabel>Titel</FieldLabel>
          <input value={title} onChange={(event) => setTitle(event.target.value)} required />
        </label>
      </div>
      {patientId !== '' ? (
        <div className="field-stack">
          <p className="muted">Nicht abgerechnete Sitzungen dieses Patienten.</p>
          {available.length === 0 ? <p className="muted">Keine Sitzung zur Übernahme.</p> : null}
          {available.length > 0 ? (
            <>
              <label className="checkline session-pick-all">
                <input
                  type="checkbox"
                  checked={selected.length === available.length}
                  onChange={(event) =>
                    setSelected(event.target.checked ? available.map((session) => session.id) : [])
                  }
                />
                Alle auswählen
              </label>
              <ul className="session-pick">
                {available.map((session) => (
                  <li key={session.id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={selected.includes(session.id)}
                        onChange={(event) =>
                          setSelected((current) =>
                            event.target.checked
                              ? [...current, session.id]
                              : current.filter((id) => id !== session.id),
                          )
                        }
                      />
                      <span className="nowrap">
                        Sitzung vom {formatGermanDate(session.date)} ({session.durationMinutes}{' '}
                        Min.)
                      </span>
                      {session.excerpt ? (
                        <span className="muted session-pick-excerpt" title={session.excerpt}>
                          {session.excerpt}
                        </span>
                      ) : null}
                    </label>
                  </li>
                ))}
              </ul>
              <div className="form-actions">
                <button
                  type="button"
                  className="button ghost"
                  disabled={selected.length === 0}
                  onClick={() =>
                    addSessions(available.filter((session) => selected.includes(session.id)))
                  }
                >
                  Ausgewählte übernehmen
                </button>
              </div>
            </>
          ) : null}
        </div>
      ) : null}
      <h2>Positionen</h2>
      <div className="field-stack">
        {lines.map((line, index) => (
          <article key={line.key} className="field-card">
            <div className="field-card-head">
              <strong>Position {index + 1}</strong>
              <DangerAction
                kind="remove"
                accessibleLabel={`Position ${index + 1} entfernen`}
                skipConfirm={isUntouchedLine(line)}
                confirm={{
                  title: 'Position entfernen?',
                  description: removeLineDescription(line, index + 1),
                }}
                onConfirm={() =>
                  setLines((current) => {
                    const next = current.filter((item) => item.key !== line.key);
                    return next.length > 0 ? next : [emptyLine()];
                  })
                }
              />
            </div>
            <div className="form-grid flat even compact">
              <MarkdownEditor
                area="rechnungen"
                className="field-full"
                label="Text"
                accessibleLabel={`Text der Position ${index + 1}`}
                compact
                initial={line.text}
                content={line.text}
                acceptedProposal={line.proposal}
                maxLength={INVOICE_LINE_TEXT_MAX}
                onChange={(text) => updateLine(line.key, { text })}
              />
              {line.sessionNoteId !== null ? (
                <fieldset className="field-full billing-mode">
                  <legend>Abrechnungsart</legend>
                  <label>
                    <input
                      type="radio"
                      name={`mode-${line.key}`}
                      checked={line.billingMode !== 'time'}
                      onChange={() => changeMode(line, 'flat')}
                    />{' '}
                    Pauschal
                  </label>
                  <label>
                    <input
                      type="radio"
                      name={`mode-${line.key}`}
                      checked={line.billingMode === 'time'}
                      onChange={() => changeMode(line, 'time')}
                    />{' '}
                    Nach Zeit
                  </label>
                </fieldset>
              ) : null}
              <label>
                <FieldLabel>Menge</FieldLabel>
                <input
                  value={line.quantity}
                  data-error={
                    parseDecimal(line.quantity) === null ? 'Bitte eine Zahl eingeben.' : undefined
                  }
                  onChange={(event) => updateLine(line.key, { quantity: event.target.value })}
                  required
                  readOnly={line.sessionNoteId !== null}
                />
              </label>
              <label>
                <FieldLabel>Einheit</FieldLabel>
                <input
                  value={line.unit}
                  onChange={(event) => updateLine(line.key, { unit: event.target.value })}
                  required
                  readOnly={line.sessionNoteId !== null}
                />
              </label>
              <label>
                <FieldLabel>
                  {line.billingMode === 'time'
                    ? 'Stundensatz (netto)'
                    : line.billingMode === 'flat'
                      ? 'Preis je Sitzung (netto)'
                      : 'Einzelpreis netto'}
                </FieldLabel>
                <UnitInput unit={priceUnit(line.billingMode)}>
                  <input
                    value={line.unitPrice}
                    onChange={(event) => updateLine(line.key, { unitPrice: event.target.value })}
                    inputMode="decimal"
                    required
                    data-error={
                      parseDecimal(line.unitPrice) === null
                        ? 'Bitte einen Betrag wie 80,00 eingeben.'
                        : undefined
                    }
                  />
                </UnitInput>
              </label>
              <p className="muted field-note">Betrag {lineAmount(line)}</p>
              <div className="field-switch">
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
                <p className="field-help">
                  {!vatLocked && line.vat ? '19 % MwSt.' : 'umsatzsteuerfrei'}
                </p>
              </div>
              {line.billingMode === 'time' && line.durationMinutes !== null ? (
                <p className="field-help field-full">{roundingHint(line.durationMinutes)}</p>
              ) : null}
            </div>
          </article>
        ))}
      </div>
      <div className="form-actions">
        <button
          type="button"
          className="button ghost"
          onClick={() => setLines((current) => [...current, emptyLine()])}
        >
          Position hinzufügen
        </button>
      </div>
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
      {checked && textError ? (
        <p className="banner error" role="alert">
          {textError}
        </p>
      ) : null}
      <FormActions
        mode="issue"
        saving={saving}
        savingLabel="Wird geprüft …"
        disabled={!practiceReady}
        onCancel={() => void guard.cancel(onCancel)}
      >
        <PdfPreview
          path="/api/invoices/preview"
          title="Vorschau der Rechnung"
          disabled={saving}
          validate={() => {
            const invalid = patientId !== '' && lineTextError(lines) !== null;
            setChecked(invalid);
            return !invalid;
          }}
          body={() => (patientId === '' ? 'Der Patient fehlt.' : previewBody(draftOf(patientId)))}
        />
      </FormActions>
      {confirming && patient ? (
        <InvoiceIssueDialog
          patientName={patient.name}
          recipient={confirming.recipient}
          amount={totals.gross}
          onClose={() => setConfirming(null)}
          onIssue={(send) => issue(patient.id, send)}
        />
      ) : null}
    </ValidatedForm>
  );
}

function sessionLine(session: BillableSession, settings: InvoiceSettings): DraftLine {
  const mode = settings.sessionBillingMode;
  const draft = sessionDraft(mode, session.durationMinutes);
  return {
    key: nextKey(),
    text: session.text,
    proposal: session.text,
    quantity: mode === 'time' ? displayHoursDe(draft.quantity) : draft.quantity,
    unit: draft.unit,
    unitPrice: defaultPrice(mode, settings),
    vat: false,
    sessionNoteId: session.id,
    billingMode: mode,
    durationMinutes: session.durationMinutes,
  };
}

function defaultPrice(mode: 'flat' | 'time', settings: InvoiceSettings): string {
  const price = mode === 'time' ? settings.defaultHourlyRate : settings.defaultSessionPrice;
  return price ? displayHoursDe(price) : '';
}

function sessionDraft(mode: 'flat' | 'time', durationMinutes: number) {
  if (mode === 'time') {
    return { quantity: hoursQuantity(durationMinutes), unit: 'Std.' };
  }
  return { quantity: '1', unit: 'Sitzung' };
}

function lineAmount(line: DraftLine): string {
  const price = parseDecimal(line.unitPrice);
  if (price === null) return '—';
  if (line.billingMode === 'time' && line.durationMinutes !== null) {
    return formatMoney(centsText(timeLineNetCents(line.durationMinutes, centsOf(price))));
  }
  const quantity = parseDecimal(line.quantity);
  if (quantity === null) return '—';
  return formatMoney((quantity * price).toFixed(2));
}

function centsOf(value: number): bigint {
  return BigInt(Math.round(value * 100));
}

function centsText(cents: bigint): string {
  const whole = cents / 100n;
  const fraction = (cents % 100n).toString().padStart(2, '0');
  return `${whole}.${fraction}`;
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
    const price = parseDecimal(line.unitPrice);
    if (price === null) continue;
    const net =
      line.billingMode === 'time' && line.durationMinutes !== null
        ? Number(timeLineNetCents(line.durationMinutes, centsOf(price))) / 100
        : (parseDecimal(line.quantity) ?? 0) * price;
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
