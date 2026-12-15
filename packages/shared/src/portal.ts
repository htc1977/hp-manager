/** Termin, wie ihn das Portal zeigt. Ohne Notiz, Aufgabe und Kalenderdaten. */
export interface PortalAppointment {
  id: number;
  title: string;
  startsAt: string;
  endsAt: string;
  location: string;
}

/** Rechnung, wie sie das Portal zeigt. */
export interface PortalInvoice {
  id: number;
  number: string;
  issuedOn: string;
  title: string;
  grossAmount: string;
}

/** Freigegebenes Dokument im Portal. */
export interface PortalDocument {
  id: number;
  title: string;
  fileName: string;
  createdAt: string;
}

/** Dokument auf der Patientenseite. Der Speicherpfad steht hier nicht. */
export interface PatientDocumentItem {
  id: number;
  title: string;
  fileName: string;
  released: boolean;
  createdAt: string;
}

export type PortalAccountState = 'none' | 'invited' | 'active';

export interface PortalAccountStatus {
  state: PortalAccountState;
}

export const DOCUMENT_TITLE_MAX = 200;
export const DOCUMENT_MAX_BYTES = 15 * 1024 * 1024;
