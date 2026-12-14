export const SERVICE_NAME = 'hp';
export const APP_VERSION = '0.1.0';
export const DEFAULT_APP_TITLE = 'Praxisverwaltung';

export interface HealthResponse {
  status: 'ok';
  service: typeof SERVICE_NAME;
  timezone: string;
}

export interface DatabaseConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

export interface SecretsConfig {
  encryptionKey: string;
}

export interface AppSectionConfig {
  port: number;
  timezone: string;
  /** Öffentliche Adresse ohne Pfad am Ende. Leer, wenn sie nicht gesetzt ist. */
  publicUrl: string | null;
}

/** Feste Volumes. Fehlt der Block in der Konfiguration, gelten diese Pfade. */
export interface PathsConfig {
  invoices: string;
  documents: string;
  data: string;
}

export interface AuthUserConfig {
  username: string;
  displayName: string;
  password: string;
  email?: string;
}

export const DEFAULT_SESSION_TTL_MINUTES = 480;
export const MIN_SESSION_TTL_MINUTES = 1;
export const MAX_SESSION_TTL_MINUTES = 43_200;

export interface AuthConfig {
  sessionSecret: string;
  cookieSecure: boolean;
  /** Gültigkeit der Anmeldung in Minuten. */
  sessionTtlMinutes: number;
  users: AuthUserConfig[];
}

/** Angemeldeter Mitarbeiter. Patientenkonten sind eine andere Anmeldung. */
export interface AuthUser {
  id: number;
  username: string;
  displayName: string;
  role: string;
}

export const ADMINISTRATOR_ROLE = 'administrator';
export const HEILPRAKTIKER_ROLE = 'heilpraktiker';
export const ASSISTENT_ROLE = 'assistent';

export const STAFF_ROLES: readonly { key: string; label: string }[] = [
  { key: ADMINISTRATOR_ROLE, label: 'Administrator' },
  { key: HEILPRAKTIKER_ROLE, label: 'Heilpraktiker' },
  { key: ASSISTENT_ROLE, label: 'Assistent' },
];

export function roleLabel(key: string): string {
  return STAFF_ROLES.find((role) => role.key === key)?.label ?? key;
}

export const PASSWORD_RESET_NOTICE =
  'Wenn ein Konto zu dieser Adresse existiert, ist eine E-Mail unterwegs. Der Link gilt 15 Minuten.';

export interface RoleItem {
  id: number;
  key: string;
  label: string;
}

export interface UserListItem {
  id: number;
  username: string;
  displayName: string;
  email: string | null;
  role: RoleItem;
}

export interface AppConfig {
  app: AppSectionConfig;
  database: DatabaseConfig;
  secrets: SecretsConfig;
  auth: AuthConfig;
  paths: PathsConfig;
}

/** SMTP aus der Administration. Das Passwort steht hier nicht. */
export interface SmtpSettingsView {
  host: string;
  port: number | null;
  secure: boolean;
  user: string;
  fromAddress: string;
  fromName: string;
  passwordSet: boolean;
}

export interface SmtpSettingsWrite {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string | null;
  fromAddress: string;
  fromName: string;
}

export interface MailDebugSettings {
  enabled: boolean;
}

export const PATIENT_PAGE_SIZE = 30;

export const PATIENT_GENDERS = [
  { key: 'weiblich', label: 'weiblich' },
  { key: 'maennlich', label: 'männlich' },
  { key: 'divers', label: 'divers' },
  { key: 'keine_angabe', label: 'keine Angabe' },
] as const;

export type PatientGender = (typeof PATIENT_GENDERS)[number]['key'];

export function patientGenderLabel(key: string): string {
  return PATIENT_GENDERS.find((item) => item.key === key)?.label ?? key;
}

/** Stammdaten, wie sie Formular und Detail sprechen. Leere optionale Felder sind "". */
export interface PatientRecord {
  id: number;
  name: string;
  salutation: string;
  street: string;
  houseNumber: string;
  postalCode: string;
  city: string;
  email: string;
  phone: string;
  /** ISO-Datum JJJJ-MM-TT. */
  birthDate: string;
  gender: PatientGender;
  notes: string;
  active: boolean;
}

export interface PatientWrite {
  name: string;
  salutation: string;
  street: string;
  houseNumber: string;
  postalCode: string;
  city: string;
  email: string;
  phone: string;
  birthDate: string;
  gender: string;
  notes: string;
}

export interface PatientListItem {
  id: number;
  name: string;
  email: string;
  city: string;
  birthDate: string;
  active: boolean;
}

export interface PatientListResponse {
  items: PatientListItem[];
  total: number;
  page: number;
  pageSize: number;
}

/** Eintrag für Auswahlfelder neuer Termine und Rechnungen. Nur aktive Patienten. */
export interface PatientOption {
  id: number;
  name: string;
  email: string;
}

export interface PatientAuditChange {
  id: number;
  actor: string;
  at: string;
  before: Record<string, string | boolean | null> | null;
  after: Record<string, string | boolean | null> | null;
}

/** Kennzahlen, die erst mit Sitzungen, Terminen und Rechnungen gefüllt werden. */
export interface PatientIndicators {
  openInvoices: null;
  lastSession: null;
  nextAppointment: null;
}

export interface PatientDetail extends PatientRecord {
  audit: PatientAuditChange[];
  indicators: PatientIndicators;
}
