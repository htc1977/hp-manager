import { useEffect, useState } from 'react';
import {
  documentCanPreview,
  documentTemplateKindLabel,
  type PortalAnamnesisItem,
  type PortalAppointment,
  type PortalDocument,
  type PortalInvoice,
} from '@hp/shared';
import { Link } from 'react-router';
import { ApiError, api } from '../api';
import { formatAppointmentRange } from '../appointments/format';
import { formatGermanDate, formatGermanTimestamp } from '../patients/format';
import { DocumentThumb } from '../documents/DocumentThumb';
import { downloadPortalFile } from './download';
import {
  portalInvoiceBadge,
  portalInvoiceDownloadHint,
  portalInvoiceDownloadLabel,
  portalInvoiceHint,
} from './invoice-view';

export function PortalHomePage() {
  return (
    <>
      <Appointments />
      <Invoices />
      <Documents />
      <Anamneses />
    </>
  );
}

function Appointments() {
  const { items, error } = useList<PortalAppointment>('/api/portal/appointments');
  const now = Date.now();
  const upcoming = (items ?? [])
    .filter((item) => new Date(item.endsAt).getTime() >= now)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.id - b.id);
  const past = (items ?? [])
    .filter((item) => new Date(item.endsAt).getTime() < now)
    .sort((a, b) => b.startsAt.localeCompare(a.startsAt) || b.id - a.id);
  return (
    <section id="termine">
      <h2>Termine</h2>
      {error ? <p className="banner error">{error}</p> : null}
      {!items && !error ? <p className="muted">Termine werden geladen …</p> : null}
      <ul className="portal-list">
        {upcoming.map((item, index) => (
          <li key={item.id} className={index === 0 ? 'portal-card next' : 'portal-card'}>
            <div>
              <strong>{item.title}</strong>
              {index === 0 ? <span className="pill">Nächster Termin</span> : null}
              <span className="muted">{formatPortalAppointment(item.startsAt, item.endsAt)}</span>
              {item.location.trim().length > 0 ? <span>{item.location}</span> : null}
            </div>
          </li>
        ))}
      </ul>
      {items && items.length > 0 && upcoming.length === 0 ? (
        <p className="muted">Keine kommenden Termine.</p>
      ) : null}
      {past.length > 0 ? (
        <details className="portal-past">
          <summary>Vergangene Termine</summary>
          <ul className="portal-list">
            {past.map((item) => (
              <li key={item.id} className="portal-card">
                <div>
                  <strong>{item.title}</strong>
                  <span className="muted">
                    {formatPortalAppointment(item.startsAt, item.endsAt)}
                  </span>
                  {item.location.trim().length > 0 ? <span>{item.location}</span> : null}
                </div>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {items && items.length === 0 ? <p className="muted">Keine Termine.</p> : null}
    </section>
  );
}

function formatPortalAppointment(startsAt: string, endsAt: string): string {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return formatAppointmentRange(startsAt, endsAt);
  }
  const day = new Intl.DateTimeFormat('de-DE', {
    timeZone: 'Europe/Berlin',
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(start);
  const from = new Intl.DateTimeFormat('de-DE', {
    timeZone: 'Europe/Berlin',
    hour: '2-digit',
    minute: '2-digit',
  }).format(start);
  const to = new Intl.DateTimeFormat('de-DE', {
    timeZone: 'Europe/Berlin',
    hour: '2-digit',
    minute: '2-digit',
  }).format(end);
  return `${day}, ${from}–${to}`;
}

function Invoices() {
  const { items, error } = useList<PortalInvoice>('/api/portal/invoices');
  const [downloadError, setDownloadError] = useState<string | null>(null);
  return (
    <section id="rechnungen">
      <h2>Rechnungen</h2>
      {error ? <p className="banner error">{error}</p> : null}
      {downloadError ? <p className="banner error">{downloadError}</p> : null}
      {!items && !error ? <p className="muted">Rechnungen werden geladen …</p> : null}
      <ul className="portal-list">
        {(items ?? []).map((item) => {
          const badge = portalInvoiceBadge(item);
          const hint = portalInvoiceHint(item);
          const downloadHint = portalInvoiceDownloadHint(item);
          const related = item.cancelledBy ?? item.cancels;
          return (
            <li
              key={item.id}
              id={`rechnung-${item.id}`}
              className={
                item.cancellationStatus === 'cancelled' ? 'portal-card cancelled' : 'portal-card'
              }
            >
              <div>
                <strong>{item.number}</strong>
                <span>{item.title}</span>
                <span className="muted">
                  {formatGermanDate(item.issuedOn)} · {euro(item.grossAmount)}
                </span>
                {badge ? (
                  <span>
                    <span className={badge.className}>{badge.label}</span>
                  </span>
                ) : null}
                {hint ? <p className="portal-invoice-hint">{hint}</p> : null}
                {related ? (
                  <p>
                    <a href={`#rechnung-${related.id}`}>{related.number} anzeigen</a>
                  </p>
                ) : null}
              </div>
              <div className="portal-invoice-download">
                {downloadHint ? <p className="muted">{downloadHint}</p> : null}
                <button
                  type="button"
                  className="button"
                  aria-label={portalInvoiceDownloadLabel(item.number)}
                  onClick={() =>
                    void downloadPortalFile(
                      `/api/portal/invoices/${item.id}/pdf`,
                      `${item.number}.pdf`,
                    ).catch((caught: unknown) =>
                      setDownloadError(
                        caught instanceof ApiError
                          ? caught.message
                          : 'Die Rechnung ist nicht erreichbar.',
                      ),
                    )
                  }
                >
                  PDF herunterladen
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      {items && items.length === 0 ? <p className="muted">Keine Rechnungen.</p> : null}
    </section>
  );
}

function Documents() {
  const { items, error } = useList<PortalDocument>('/api/portal/documents');
  const [downloadError, setDownloadError] = useState<string | null>(null);
  return (
    <section id="dokumente">
      <h2>Dokumente</h2>
      {error ? <p className="banner error">{error}</p> : null}
      {downloadError ? <p className="banner error">{downloadError}</p> : null}
      {!items && !error ? <p className="muted">Dokumente werden geladen …</p> : null}
      <ul className="portal-list">
        {(items ?? []).map((item) => (
          <li key={item.id} className="portal-card document-card">
            {documentCanPreview(item.mimeType) ? (
              <Link
                className="document-thumb-link"
                to={`/portal/dokumente/${item.id}`}
                aria-label={`${item.title} anzeigen`}
              >
                <DocumentThumb
                  fileUrl={`/api/portal/documents/${item.id}/file?inline=1`}
                  mimeType={item.mimeType}
                  title={item.title}
                />
              </Link>
            ) : (
              <DocumentThumb
                fileUrl={`/api/portal/documents/${item.id}/file?inline=1`}
                mimeType={item.mimeType}
                title={item.title}
              />
            )}
            <div>
              <strong>{item.title}</strong>
              {item.kind ? (
                <span className="pill">{documentTemplateKindLabel(item.kind)}</span>
              ) : null}
              <span className="muted">{formatGermanTimestamp(item.createdAt)}</span>
            </div>
            {documentCanPreview(item.mimeType) ? (
              <Link className="button ghost" to={`/portal/dokumente/${item.id}`}>
                Anzeigen
              </Link>
            ) : null}
            <button
              type="button"
              className="button"
              aria-label={`${item.title} herunterladen`}
              onClick={() =>
                void downloadPortalFile(
                  `/api/portal/documents/${item.id}/file`,
                  item.fileName,
                ).catch((caught: unknown) =>
                  setDownloadError(
                    caught instanceof ApiError
                      ? caught.message
                      : 'Das Dokument ist nicht erreichbar.',
                  ),
                )
              }
            >
              Herunterladen
            </button>
          </li>
        ))}
      </ul>
      {items && items.length === 0 ? <p className="muted">Keine freigegebenen Dokumente.</p> : null}
    </section>
  );
}

function Anamneses() {
  const { items, error } = useList<PortalAnamnesisItem>('/api/portal/anamneses');
  return (
    <section id="anamnesen">
      <h2>Anamnesen</h2>
      {error ? <p className="banner error">{error}</p> : null}
      {!items && !error ? <p className="muted">Bögen werden geladen …</p> : null}
      <ul className="portal-list">
        {(items ?? []).map((item) => (
          <li key={item.id}>
            <Link to={`/portal/anamnesen/${item.id}`}>
              <strong>{item.templateName}</strong>
              <span className="muted">
                {item.submitted && item.lastVersionAt
                  ? `Abgeschlossen ${formatGermanTimestamp(item.lastVersionAt)}`
                  : item.lastVersionAt
                    ? `Angaben werden geändert · zuletzt abgeschlossen ${formatGermanTimestamp(item.lastVersionAt)}`
                    : 'Noch nicht abgeschlossen'}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {items && items.length === 0 ? (
        <p className="muted">Ihnen ist noch kein Anamnese-Bogen zugewiesen.</p>
      ) : null}
    </section>
  );
}

function useList<T>(path: string): { items: T[] | null; error: string | null } {
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    api<T[]>(path, { signal: controller.signal })
      .then(setItems)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(caught instanceof ApiError ? caught.message : 'Die Daten sind nicht erreichbar.');
      });
    return () => controller.abort();
  }, [path]);
  return { items, error };
}

function euro(value: string): string {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return value;
  return new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(amount);
}
