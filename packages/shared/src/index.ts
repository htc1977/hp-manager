export const SERVICE_NAME = 'hp';
import type { EditorConfig } from './editor';

export { APP_VERSION } from './app-version';
export * from './list-sort';
export * from './mail-templates';
export {
  DEFAULT_EDITOR_FORMATS,
  DEFAULT_INVOICE_EDITOR_FORMATS,
  defaultEditorFormats,
  EDITOR_AREAS,
  EDITOR_FORMATS,
  type EditorArea,
  type EditorConfig,
  type EditorFormat,
} from './editor';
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

export const STAFF_OTP_TOTP = 'totp';
export const STAFF_OTP_EMAIL = 'email';
export type StaffOtpMethod = typeof STAFF_OTP_TOTP | typeof STAFF_OTP_EMAIL;

/** Zweiter Schritt der Mitarbeiter-Anmeldung. Noch keine Sitzung. */
export interface StaffOtpChallenge {
  otpRequired: true;
  method: StaffOtpMethod;
}

export type StaffLoginResult = AuthUser | StaffOtpChallenge;

export function isStaffOtpChallenge(value: StaffLoginResult): value is StaffOtpChallenge {
  return 'otpRequired' in value && value.otpRequired === true;
}

export interface StaffOtpStatus {
  enabled: boolean;
  method: StaffOtpMethod | null;
  emailAvailable: boolean;
  globallyDisabled: boolean;
  pendingMethod: StaffOtpMethod | null;
}

export interface StaffOtpSetup {
  method: StaffOtpMethod;
  secret?: string;
  otpauthUrl?: string;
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

/** Benutzer, Vorlagen, SMTP, Kalender, Rechnungseinstellungen, Debug, Fristen. */
export function canAdminister(role: string): boolean {
  return role === ADMINISTRATOR_ROLE;
}

export function canManageUsers(role: string): boolean {
  return canAdminister(role);
}

/** Löschvormerkung und Löschlauf. Der Assistent bleibt außen vor. */
export function canErasePatients(role: string): boolean {
  return role === ADMINISTRATOR_ROLE || role === HEILPRAKTIKER_ROLE;
}

/** Einwilligung löschen. Der Assistent bleibt außen vor. */
export function canDeleteConsents(role: string): boolean {
  return role === ADMINISTRATOR_ROLE || role === HEILPRAKTIKER_ROLE;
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
  editor: EditorConfig;
}

/** SMTP aus der Administration. Das Passwort steht hier nicht. */
export const SMTP_PORTS = [25, 465, 587] as const;
export type SmtpPort = (typeof SMTP_PORTS)[number];

export interface SmtpSettingsView {
  host: string;
  port: number | null;
  secure: boolean;
  requireTls: boolean;
  user: string;
  fromAddress: string;
  fromName: string;
  passwordSet: boolean;
}

export interface SmtpSettingsWrite {
  host: string;
  port: number;
  secure: boolean;
  requireTls?: boolean;
  user: string;
  password: string | null;
  fromAddress: string;
  fromName: string;
}

export interface SmtpTestResult {
  ok: true;
}

export interface PracticeRecord {
  name: string;
  street: string;
  postalCode: string;
  city: string;
  email: string;
  phone: string;
}

export interface MailDebugSettings {
  enabled: boolean;
}

export const PATIENT_PAGE_SIZE = 30;

/** Kalendertag in Europe/Berlin, Format JJJJ-MM-TT. */
export function todayInBerlin(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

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
  pendingDeletion: boolean;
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

export type PatientAuditKind = 'change' | 'access' | 'deletion_requested' | 'deletion_revoked';

export interface PatientAuditChange {
  id: number;
  actor: string;
  at: string;
  kind: PatientAuditKind;
  before: Record<string, string | boolean | null> | null;
  after: Record<string, string | boolean | null> | null;
}

/** Gesetzte Löschvormerkung. Das Fristende ist ein Kalendertag. */
export interface PatientDeletion {
  requestedAt: string;
  purgeAfter: string;
  requestedBy: string;
}

export interface PatientAppointmentRef {
  id: number;
  title: string;
  /** ISO-Zeitpunkt des maßgeblichen Beginns. */
  startsAt: string;
}

export interface PatientAnamnesisRef {
  id: number;
  templateName: string;
}

/** So viele offene Anamnesen nennt die Übersicht einzeln. */
export const PATIENT_OPEN_ANAMNESES_SHOWN = 3;

/** Kennzahlen der Patientenakte. */
export interface PatientIndicators {
  openInvoices: number;
  /** Bruttosumme der offenen Rechnungen. */
  openInvoiceAmount: string;
  /** ISO-Datum der neuesten Sitzung. Leer, solange keine Sitzung existiert. */
  lastSession: string | null;
  /** ISO-Zeitpunkt. Leer, wenn kein relevanter Termin ab jetzt existiert. */
  nextAppointment: string | null;
  upcomingAppointment: PatientAppointmentRef | null;
  /** Spätester relevanter Termin vor jetzt. */
  previousAppointment: PatientAppointmentRef | null;
  openAnamneses: number;
  openAnamnesisItems: PatientAnamnesisRef[];
}

export {
  APPOINTMENT_DECISIONS,
  APPOINTMENT_LOCATION_MAX,
  APPOINTMENT_NOTES_MAX,
  APPOINTMENT_PAGE_SIZE,
  APPOINTMENT_CANCEL_BY,
  APPOINTMENT_STATUSES,
  APPOINTMENT_TASK_KINDS,
  appointmentCancelByLabel,
  APPOINTMENT_TITLE_MAX,
  CALDAV_SYNC_JOB,
  CALDAV_SYNC_LABEL,
  CALDAV_SYNC_SCHEDULE_LABEL,
  appointmentStatusLabel,
  appointmentTaskKindLabel,
  syncRunStatusLabel,
  type AppointmentAuditChange,
  type AppointmentCancelBy,
  CALDAV_LOOKBACK_DAYS,
  DEFAULT_CALENDAR_HOURS,
  calendarHoursError,
  CLOCK_FORMAT_ERROR,
  parseClock,
  calendarDayDraftErrors,
  calendarHoursChanged,
  withCalendarHoursDraft,
  type AppointmentCalendarItem,
  type AppointmentCalendarResponse,
  type CalendarDayHours,
  type CaldavLookbackDays,
  type ExternalCalendarItem,
  type AppointmentDecision,
  type AppointmentDetail,
  type AppointmentListItem,
  type AppointmentListResponse,
  type AppointmentRecord,
  type AppointmentReminderPendingView,
  type AppointmentReminderRunView,
  type AppointmentSettings,
  type AppointmentStatus,
  type AppointmentTaskItem,
  type AppointmentTaskKind,
  type AppointmentTaskCount,
  type AppointmentTaskListResponse,
  type AppointmentWrite,
  type CaldavJobOverview,
  type CaldavJobView,
  type CaldavSettingsView,
  type CaldavSettingsWrite,
  type CaldavTestResult,
  type SyncRunStatus,
  type SyncRunView,
  type SyncTrigger,
} from './appointments';
export {
  berlinParts,
  caldavSyncSlot,
  formatBerlinInput,
  nextBerlinDay,
  parseAppointmentInstant,
  startOfBerlinDay,
  zonedInstant,
  type BerlinParts,
} from './time';
export {
  APPOINTMENT_CALENDAR_MAX_DAYS,
  APPOINTMENT_DEFAULT_DURATION_MINUTES,
  APPOINTMENT_DURATION_MAX,
  APPOINTMENT_DURATION_MIN,
  APPOINTMENT_REMINDER_DAYS_DEFAULT,
  APPOINTMENT_REMINDER_DAYS_MAX,
  APPOINTMENT_REMINDER_DAYS_MIN,
  APPOINTMENT_REMINDER_JOB,
  APPOINTMENT_REMINDER_SCHEDULE_LABEL,
  addBerlinMinutes,
  addCalendarDays,
  appointmentDurationError,
  appointmentReminderDaysError,
  appointmentReminderDue,
  berlinDateOfInstant,
  calendarDayCount,
  isoWeekOfBerlinDate,
  mondayOfIsoWeek,
  occupyingRange,
  parseWeekInput,
  rangesOverlap,
  weekInputValue,
  type IsoWeek,
  type OccupyingAppointment,
} from './appointment-calendar';

export const SESSION_PAGE_SIZE = 30;
export const SESSION_CONTENT_MAX = 20_000;
export const SESSION_DURATION_MAX = 1440;

export const SESSION_BILLING_STATUSES = [
  { key: 'unbilled', label: 'nicht abgerechnet' },
  { key: 'billed', label: 'abgerechnet' },
] as const;

export type SessionBillingStatus = (typeof SESSION_BILLING_STATUSES)[number]['key'];

export function sessionBillingLabel(key: string): string {
  return SESSION_BILLING_STATUSES.find((item) => item.key === key)?.label ?? key;
}

/** Sitzung, wie Formular und Ansicht sie sprechen. Leere Uhrzeiten sind null. */
export interface SessionRecord {
  id: number;
  patientId: number;
  patientName: string;
  /** ISO-Datum JJJJ-MM-TT. */
  date: string;
  /** Eingegebene Minuten oder die Differenz aus Start und Ende. */
  durationMinutes: number;
  startsAt: string | null;
  endsAt: string | null;
  content: string;
  billingStatus: SessionBillingStatus;
}

export interface SessionWrite {
  date: string;
  durationMinutes: number | null;
  startsAt: string | null;
  endsAt: string | null;
  content: string;
  billingStatus?: SessionBillingStatus;
}

export interface SessionListItem {
  id: number;
  patientId: number;
  patientName: string;
  date: string;
  durationMinutes: number;
  startsAt: string | null;
  endsAt: string | null;
  excerpt: string;
  billingStatus: SessionBillingStatus;
  /** Rechnung, der die Sitzung zugeordnet ist. */
  invoice: SessionInvoiceLink | null;
}

export interface SessionInvoiceLink {
  id: number;
  number: string;
}

export interface SessionListResponse {
  items: SessionListItem[];
  /** Name des gefilterten Patienten, auch ohne Treffer. */
  patientName?: string;
  total: number;
  page: number;
  pageSize: number;
}

export type SessionAuditValue = string | number | boolean | null;

export interface SessionAuditChange {
  id: number;
  actor: string;
  at: string;
  before: Record<string, SessionAuditValue> | null;
  after: Record<string, SessionAuditValue> | null;
  /** Rechnung, deren Nummer dieser Eintrag nennt. */
  invoiceId?: number;
}

export interface SessionDetail extends SessionRecord {
  invoice: SessionInvoiceLink | null;
  audit: SessionAuditChange[];
}

export interface PatientDetail extends PatientRecord {
  audit: PatientAuditChange[];
  indicators: PatientIndicators;
  deletion: PatientDeletion | null;
}

export {
  ANAMNESIS_DATE_MAX,
  ANAMNESIS_DATE_MIN,
  ANAMNESIS_FIELDS_MAX,
  ANAMNESIS_FIELD_TYPES,
  ANAMNESIS_LABEL_MAX,
  ANAMNESIS_NAME_MAX,
  ANAMNESIS_OPTIONS_MAX,
  ANAMNESIS_OPTIONS_MIN,
  ANAMNESIS_OPTION_MAX,
  ANAMNESIS_TEXT_MAX,
  ANAMNESIS_FILL_STATUSES,
  anamnesisFieldTypeLabel,
  anamnesisFillStatusLabel,
  compareAnamnesisAnswers,
  isAnamnesisFieldType,
  type AnamnesisAnswer,
  type AnamnesisAnswerChange,
  type AnamnesisVersion,
  type PortalAnamnesis,
  type PortalAnamnesisItem,
  type PortalPrincipal,
  type AnamnesisAnswers,
  type AnamnesisAuditChange,
  type AnamnesisAuditValue,
  type AnamnesisCreate,
  type AnamnesisDetail,
  type AnamnesisLink,
  type AnamnesisResend,
  type AnamnesisField,
  type AnamnesisFieldType,
  type AnamnesisFillStatus,
  type AnamnesisListItem,
  type AnamnesisRecord,
  type AnamnesisTemplateDetail,
  type AnamnesisTemplateListItem,
  type AnamnesisTemplateOption,
  type AnamnesisTemplateRecord,
  type AnamnesisTemplateWrite,
  type AnamnesisWrite,
} from './anamnesis';
export {
  INVOICE_PAGE_SIZE,
  INVOICE_CANCELLATION_REASON_MAX,
  CANCELLATION_STATUSES,
  cancellationStatusLabel,
  isInvoiceStatusFilter,
  type CancellationStatus,
  type InvoiceLink,
  type InvoiceStatusFilter,
  INVOICE_TITLE_MAX,
  INVOICE_LINE_TEXT_MAX,
  INVOICE_VAT_PERCENT,
  REMINDER_STATUSES,
  canIssueInvoices,
  invoiceRecipient,
  reminderStatusLabel,
  shownReminderStatus,
  PAYMENT_STATUSES,
  paymentStatusLabel,
  type BillableSession,
  type InvoiceDetail,
  type InvoiceLineRecord,
  type InvoiceListItem,
  type InvoiceListResponse,
  type InvoiceParties,
  type InvoicePartyPatient,
  type InvoicePractice,
  type InvoiceSettings,
  type InvoiceSettingsView,
  type InvoiceSetup,
  type InvoiceTotals,
  type PaymentStatus,
  type ReminderStatus,
} from './invoice';
export { displayHours, displayHoursDe, hoursQuantity, timeLineNetCents } from './invoice-time';
export {
  DEFAULT_INVOICE_NUMBER_PATTERN,
  DEFAULT_INVOICE_NUMBER_START,
  INVOICE_NUMBER_MAX,
  INVOICE_NUMBER_START_MAX,
  formatInvoiceNumber,
  invoiceNumberFileSafe,
  invoiceNumberPatternError,
  invoiceNumberStartError,
  invoiceNumberUsesYear,
} from './invoice-number';
export {
  FONT_BYTE_LIMIT,
  canonicalFontFamily,
  fontFaces,
  fontFamilyInUse,
  fontFamilyOptions,
  fontStyleLabel,
  fontStyleOf,
  usedFontFaceIds,
  type FontFaceIds,
  type FontFamilyOption,
  type PracticeFontInfo,
  type PracticeFontStyle,
} from './fonts';
export * from './document-letterhead';
export {
  DOCUMENT_TEMPLATE_BODY_MAX,
  DOCUMENT_TEMPLATE_KIND_KEYS,
  DOCUMENT_TEMPLATE_KINDS,
  DOCUMENT_TEMPLATE_NAME_MAX,
  DOCUMENT_TEMPLATE_PLACEHOLDERS,
  DOCUMENT_TEMPLATE_PLACEHOLDER_LABELS,
  type DocumentTextPreview,
  type DocumentTemplatePlaceholder,
  documentTemplateKindLabel,
  isDocumentTemplateKind,
  rewriteTemplatePlaceholders,
  templateUsesExtraText,
  type DocumentFromTemplate,
  type DocumentOrigin,
  type DocumentTemplateAuditChange,
  type DocumentTemplateAuditValue,
  type DocumentTemplateCreate,
  type DocumentTemplateDetail,
  type DocumentTemplateKind,
  type DocumentTemplateListItem,
  type DocumentTemplateOption,
  type DocumentTemplateRecord,
  type DocumentTemplateWrite,
  type PrescriptionCreate,
} from './documents';
export {
  DOCUMENT_MAX_BYTES,
  DOCUMENT_TITLE_MAX,
  documentCanPreview,
  type PatientDocumentItem,
  type PatientDocumentListItem,
  type PortalAccountState,
  type PortalAccountStatus,
  type PortalAppointment,
  type PortalDocument,
  type PortalInvoice,
} from './portal';
export {
  THERAPY_CONTENT_MAX,
  THERAPY_TITLE_MAX,
  type TherapyAuditChange,
  type TherapyAuditValue,
  type TherapyPlanDetail,
  type TherapyPlanListItem,
  type TherapyPlanRecord,
  type TherapyPlanWrite,
} from './therapy';
export {
  CONSENT_DECISIONS,
  CONSENT_SUBJECT_MAX,
  CONSENT_VERSION_MAX,
  DEFAULT_RETENTION_DAYS,
  DEFAULT_WEEKLY_CAPACITY_MINUTES,
  MAX_RETENTION_DAYS,
  MAX_WEEKLY_CAPACITY_MINUTES,
  MIN_RETENTION_DAYS,
  MIN_WEEKLY_CAPACITY_MINUTES,
  PROCESSOR_NAME_MAX,
  PROCESSOR_NOTES_MAX,
  PROCESSOR_PURPOSE_MAX,
  consentDecisionLabel,
  type ConsentDecision,
  type ConsentRecord,
  type ConsentWrite,
  type DeletionProtocolItem,
  type PrivacySettings,
  type ProcessorRecord,
  type ProcessorWrite,
  type PurgeResult,
} from './privacy';
export {
  STATISTICS_TREATMENT_LIMIT,
  type StatisticsMonth,
  type StatisticsReport,
  type TodayAppointment,
  type TodayOverview,
  type TreatmentCount,
} from './statistics';
export {
  APP_TITLE_MAX,
  DEFAULT_BRANDING_COLORS,
  ICON_BYTE_LIMIT,
  LOGO_BYTE_LIMIT,
  brandingColorError,
  contrastRatio,
  readableTextColor,
  isHexColor,
  type AppIconInfo,
  type AppIconKind,
  type BrandingColors,
  type BrandingColorsWrite,
  type BrandingSettings,
  type BrandingTitleWrite,
  type PublicBranding,
} from './branding';
export {
  ADDRESS_LINE_MM,
  CONTENT_LEFT_MM,
  CONTENT_RIGHT_MM,
  DEFAULT_INVOICE_LAYOUT,
  DEFAULT_ROW_PADDING_MM,
  INVOICE_PAGE_SIZES,
  LETTERHEAD_BYTE_LIMIT,
  META_COLUMN_GAP_MM,
  META_LINE_MM,
  MM_TO_PT,
  PAGE_HEIGHT_MM,
  PAGE_WIDTH_MM,
  contentHeightMm,
  defaultLayoutFor,
  reusesFirstLetterhead,
  withFollowBelowHeader,
  invoicePageSizeLabel,
  isInvoicePageSize,
  layoutError,
  layoutRanges,
  type MeasureRange,
  metaColumnOriginMm,
  metaRightEdgeMm,
  mmToPt,
  pageSizeMm,
  roundLayout,
  rowPaddingOf,
  type InvoiceLayout,
  type InvoiceLayoutView,
  type InvoicePageSize,
  type LetterheadKind,
  type LetterheadPageChoice,
} from './invoice-layout';
