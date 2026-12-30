import { useEffect, useState, type FormEvent } from 'react';
import {
  DEFAULT_INVOICE_NUMBER_PATTERN,
  DEFAULT_INVOICE_NUMBER_START,
  displayHoursDe,
  type InvoiceSettings,
} from '@hp/shared';
import { ApiError, api } from '../api';
import { useUnsavedChanges } from '../components/unsaved-changes';
import { SwitchField } from '../components/switch';
import { FieldLabel, ValidatedForm, UnitInput } from '../components/validated-form';

const EMPTY: InvoiceSettings = {
  smallBusiness: false,
  allowPositionVat: true,
  zugferdEnabled: false,
  paymentTermDays: 14,
  accountHolder: '',
  iban: '',
  bic: '',
  vatId: '',
  numberPattern: DEFAULT_INVOICE_NUMBER_PATTERN,
  numberStart: DEFAULT_INVOICE_NUMBER_START,
  fontId: null,
  sessionBillingMode: 'flat',
  defaultSessionPrice: null,
  defaultHourlyRate: null,
};

export function InvoiceSettingsPage() {
  const [settings, setSettings] = useState<InvoiceSettings>(EMPTY);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [edited, setEdited] = useState<Record<string, boolean>>({});
  useUnsavedChanges(Object.values(edited).some(Boolean));

  function track(section: string) {
    return (event: FormEvent<HTMLFormElement>) => {
      const changed = Array.from(event.currentTarget.elements).some((field) => {
        if (field instanceof HTMLInputElement) return field.value !== field.defaultValue;
        if (field instanceof HTMLSelectElement) {
          return Array.from(field.options).some(
            (option) => option.selected !== option.defaultSelected,
          );
        }
        return false;
      });
      setEdited((current) => ({ ...current, [section]: changed }));
    };
  }

  useEffect(() => {
    const controller = new AbortController();
    api<InvoiceSettings>('/api/admin/invoice-settings', { signal: controller.signal })
      .then(setSettings)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Die Einstellungen sind nicht erreichbar.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setReady(true);
      });
    return () => controller.abort();
  }, []);

  async function save(next: InvoiceSettings, section?: string) {
    const previous = settings;
    setSettings(next);
    setSaving(true);
    setError(null);
    try {
      const stored = await api<InvoiceSettings>('/api/admin/invoice-settings', {
        method: 'PUT',
        body: JSON.stringify(next),
      });
      setSettings(stored);
      if (section) setEdited((current) => ({ ...current, [section]: false }));
    } catch (caught: unknown) {
      setSettings(previous);
      setError(
        caught instanceof ApiError ? caught.message : 'Die Einstellung wurde nicht gespeichert.',
      );
    } finally {
      setSaving(false);
    }
  }

  async function onBank(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await save(
      {
        ...settings,
        paymentTermDays: Number(data.get('paymentTermDays')),
        accountHolder: String(data.get('accountHolder') ?? ''),
        iban: String(data.get('iban') ?? ''),
        bic: String(data.get('bic') ?? ''),
        vatId: String(data.get('vatId') ?? ''),
      },
      'bank',
    );
  }

  async function onNumbering(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await save(
      {
        ...settings,
        numberPattern: String(data.get('numberPattern') ?? ''),
        numberStart: Number(data.get('numberStart')),
      },
      'numbering',
    );
  }

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1>Rechnungseinstellungen</h1>
          <p className="muted">
            Schalter speichern sofort. Heilbehandlungen bleiben ohne MwSt., bis eine Position sie
            ausweist.
          </p>
        </div>
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      <div className="sections">
        <section className="panel stack">
          <h2>Steuer und E-Rechnung</h2>
          <SwitchField
            checked={settings.smallBusiness}
            disabled={!ready || saving}
            label="Kleingewerbe nach § 19 UStG"
            onChange={(smallBusiness) =>
              save({
                ...settings,
                smallBusiness,
                allowPositionVat: smallBusiness ? false : settings.allowPositionVat,
              })
            }
          />
          <SwitchField
            checked={settings.allowPositionVat && !settings.smallBusiness}
            disabled={!ready || saving || settings.smallBusiness}
            label="MwSt. auf einzelnen Positionen"
            onChange={(allowPositionVat) => save({ ...settings, allowPositionVat })}
          />
          <SwitchField
            checked={settings.zugferdEnabled}
            disabled={!ready || saving}
            label="ZUGFeRD"
            onChange={(zugferdEnabled) => save({ ...settings, zugferdEnabled })}
          />
        </section>
        <ValidatedForm
          className="panel stack"
          onChange={track('billing')}
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            void save(
              {
                ...settings,
                sessionBillingMode: data.get('sessionBillingMode') === 'time' ? 'time' : 'flat',
                defaultSessionPrice: String(data.get('defaultSessionPrice') ?? '').trim() || null,
                defaultHourlyRate: String(data.get('defaultHourlyRate') ?? '').trim() || null,
              },
              'billing',
            );
          }}
        >
          <h2>Abrechnung von Sitzungen</h2>
          <div className="form-grid flat sized">
            <label className="field-medium">
              <FieldLabel>Standard-Abrechnungsart für Sitzungen</FieldLabel>
              <select
                name="sessionBillingMode"
                defaultValue={settings.sessionBillingMode}
                key={`mode-${settings.sessionBillingMode}`}
              >
                <option value="flat">Pauschal</option>
                <option value="time">Nach Zeit</option>
              </select>
            </label>
            <label className="field-medium">
              <FieldLabel>Standardpreis je Sitzung (netto)</FieldLabel>
              <UnitInput unit="€">
                <input
                  name="defaultSessionPrice"
                  pattern="\s*\d{1,7}([.,]\d{1,2})?\s*"
                  data-pattern-message="Bitte einen Betrag wie 80,00 eingeben."
                  defaultValue={priceText(settings.defaultSessionPrice)}
                  key={`flat-${settings.defaultSessionPrice ?? ''}`}
                  inputMode="decimal"
                />
              </UnitInput>
            </label>
            <label className="field-medium">
              <FieldLabel>Standard-Stundensatz (netto)</FieldLabel>
              <UnitInput unit="€/Std.">
                <input
                  name="defaultHourlyRate"
                  pattern="\s*\d{1,7}([.,]\d{1,2})?\s*"
                  data-pattern-message="Bitte einen Betrag wie 80,00 eingeben."
                  defaultValue={priceText(settings.defaultHourlyRate)}
                  key={`hour-${settings.defaultHourlyRate ?? ''}`}
                  inputMode="decimal"
                />
              </UnitInput>
            </label>
          </div>
          <div className="form-actions">
            <button className="button" type="submit" disabled={!ready || saving}>
              Abrechnung speichern
            </button>
          </div>
        </ValidatedForm>
        <ValidatedForm className="panel stack" onChange={track('numbering')} onSubmit={onNumbering}>
          <h2>Nummernkreis</h2>
          <div className="form-grid flat sized">
            <label className="field-long">
              <FieldLabel>Muster des Nummernkreises</FieldLabel>
              <input
                name="numberPattern"
                required
                defaultValue={settings.numberPattern}
                key={`pattern-${settings.numberPattern}`}
              />
            </label>
            <label className="field-short">
              <FieldLabel>Startnummer</FieldLabel>
              <input
                name="numberStart"
                required
                type="number"
                min={1}
                max={999999}
                defaultValue={settings.numberStart}
                key={`start-${settings.numberStart}`}
              />
            </label>
          </div>
          <p className="field-help">
            Variablen: {'{nummer}'}, {'{nummer:n}'}, {'{jahr}'}, {'{monat}'}, {'{tag}'}. Die nächste
            Rechnung verwendet das gespeicherte Muster.
          </p>
          <div className="form-actions">
            <button className="button" type="submit" disabled={!ready || saving}>
              Nummernkreis speichern
            </button>
          </div>
        </ValidatedForm>
        <ValidatedForm className="panel stack" onChange={track('bank')} onSubmit={onBank}>
          <h2>Zahlung und Bankverbindung</h2>
          <div className="form-grid flat sized">
            <label className="field-short">
              <FieldLabel>Zahlungsziel</FieldLabel>
              <UnitInput unit="Tage">
                <input
                  name="paymentTermDays"
                  required
                  type="number"
                  min={0}
                  max={365}
                  defaultValue={settings.paymentTermDays}
                  key={`days-${settings.paymentTermDays}`}
                />
              </UnitInput>
            </label>
            <label className="field-long">
              <FieldLabel>Kontoinhaber</FieldLabel>
              <input
                name="accountHolder"
                defaultValue={settings.accountHolder}
                key={settings.accountHolder}
              />
            </label>
            <label className="field-long">
              <FieldLabel>IBAN</FieldLabel>
              <input name="iban" defaultValue={settings.iban} key={settings.iban} />
            </label>
            <label className="field-medium">
              <FieldLabel>BIC</FieldLabel>
              <input name="bic" defaultValue={settings.bic} key={settings.bic} />
            </label>
            <label className="field-medium">
              <FieldLabel>USt-IdNr.</FieldLabel>
              <input name="vatId" defaultValue={settings.vatId} key={settings.vatId} />
            </label>
          </div>
          <div className="form-actions">
            <button className="button" type="submit" disabled={!ready || saving}>
              Bankverbindung speichern
            </button>
          </div>
        </ValidatedForm>
      </div>
    </section>
  );
}

function priceText(price: string | null): string {
  return price ? displayHoursDe(price) : '';
}
