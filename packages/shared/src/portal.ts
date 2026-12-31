import type { CancellationStatus } from './invoice';
import type { DocumentOrigin, DocumentTemplateKind } from './documents';

/** Termin, wie ihn das Portal zeigt. Ohne Notiz, Aufgabe und Kalenderdaten. */
export interface PortalAppointment {
  id: number;
  title: string;
  startsAt: string;
  endsAt: string;
  location: string;
}

/** Verweis auf die zugehörige Rechnung oder Stornorechnung im Portal. */
export interface PortalInvoiceLink {
  id: number;
  number: string;
}

/** Rechnung, wie sie das Portal zeigt. */
export interface PortalInvoice {
  id: number;
  number: string;
  issuedOn: string;
  title: string;
  grossAmount: string;
  cancellationStatus: CancellationStatus | null;
  /** Bei einer stornierten Rechnung die Stornorechnung. */
  cancelledBy: PortalInvoiceLink | null;
  /** Bei einer Stornorechnung das stornierte Original. */
  cancels: PortalInvoiceLink | null;
}

/** Freigegebenes Dokument im Portal. */
export interface PortalDocument {
  id: number;
  title: string;
  fileName: string;
  mimeType: string;
  createdAt: string;
  /** Art eines erzeugten Dokuments. Bei einem Upload leer. */
  kind: DocumentTemplateKind | null;
}

/** Dokument auf der Patientenseite. Der Speicherpfad steht hier nicht. */
export interface PatientDocumentItem {
  id: number;
  title: string;
  fileName: string;
  mimeType: string;
  released: boolean;
  createdAt: string;
  origin: DocumentOrigin;
  kind: DocumentTemplateKind | null;
  templateName: string | null;
}

/** Eintrag der Dokumentliste mit dem Namen des Patienten. */
export interface PatientDocumentListItem extends PatientDocumentItem {
  patientName: string;
}

/** True, wenn die Datei im Browser angezeigt werden kann. */
export function documentCanPreview(mimeType: string): boolean {
  const mime = mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
  return (
    mime === 'application/pdf' ||
    mime === 'text/plain' ||
    mime === 'text/markdown' ||
    mime === 'image/png' ||
    mime === 'image/jpeg'
  );
}

export type PortalAccountState = 'none' | 'invited' | 'active';

export interface PortalAccountStatus {
  state: PortalAccountState;
  email: string;
  /** ISO-Zeitpunkt der letzten Einladung. */
  invitedAt: string | null;
  /** ISO-Zeitpunkt, bis zu dem der Einladungslink gilt. */
  inviteExpiresAt: string | null;
  /** True, wenn eine zugewiesene Anamnese einen einmaligen Portal-Link verschickt hat. */
  anamnesisLinkSent: boolean;
}

export const DOCUMENT_TITLE_MAX = 200;
export const DOCUMENT_MAX_BYTES = 15 * 1024 * 1024;
