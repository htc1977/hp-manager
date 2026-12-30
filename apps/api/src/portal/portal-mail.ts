import { withTemplate, type TemplatedMail } from '../mail/mail-template';
import { escapeHtml, mailButton, mailCode } from '../mail/mail-layout';

export const PORTAL_LOGIN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const PORTAL_LINK_INVALID = 'Der Link ist ungültig oder abgelaufen.';
export const PORTAL_MAIL_MISSING =
  'Der Patient hat keine gültige E-Mail-Adresse. Es wurde keine E-Mail versendet.';
export const PORTAL_MAIL_FAILED =
  'Die E-Mail konnte nicht versendet werden. Die Zuweisung wurde nicht angelegt.';

export function portalLoginExpiresAt(sentAt: Date): Date {
  return new Date(sentAt.getTime() + PORTAL_LOGIN_TTL_MS);
}

export function portalInviteMail(input: {
  patientName: string;
  templateName: string;
  url: string;
}): TemplatedMail {
  const greeting =
    input.patientName.trim().length > 0 ? `Guten Tag ${input.patientName.trim()},` : 'Guten Tag,';
  const text = [
    greeting,
    '',
    `die Praxis hat Ihnen den Anamnese-Bogen „${input.templateName}“ zugewiesen.`,
    'Über diesen Link melden Sie sich einmalig im Patientenportal an und füllen den Bogen aus.',
    'Der Link gilt sieben Tage und nur einmal. Später öffnen Sie den Bogen über die Anmeldung mit Ihrer E-Mail-Adresse, sobald der Zugang eingerichtet ist.',
    '',
    input.url,
    '',
    'Wenn Sie diese E-Mail nicht erwarten, ignorieren Sie sie.',
  ].join('\n');
  const html = `<p>${escapeHtml(greeting)}</p><p>die Praxis hat Ihnen den Anamnese-Bogen „${escapeHtml(input.templateName)}“ zugewiesen. Über diesen Link melden Sie sich einmalig im Patientenportal an und füllen den Bogen aus. Der Link gilt sieben Tage und nur einmal. Später öffnen Sie den Bogen über die Anmeldung mit Ihrer E-Mail-Adresse, sobald der Zugang eingerichtet ist.</p>${mailButton(input.url, 'Bogen ausfüllen')}<p>Wenn Sie diese E-Mail nicht erwarten, ignorieren Sie sie.</p>`;
  return withTemplate(
    { subject: 'Ihr Anamnese-Bogen', text, html },
    {
      kind: 'anamnesis_invite',
      values: { 'patient.name': input.patientName.trim(), 'anamnese.name': input.templateName },
      action: { url: input.url, label: 'Bogen ausfüllen' },
    },
  );
}

export function portalPageBase(value: string): boolean {
  return /^https?:\/\/[^/\s]+(?::\d+)?$/i.test(value);
}

export const PORTAL_INVITE_FAILED =
  'Die E-Mail konnte nicht versendet werden. Die Einladung wurde nicht angelegt.';
export const PORTAL_ALREADY_ACTIVE = 'Das Portal-Konto ist schon eingerichtet.';
export const PORTAL_INACTIVE = 'Ein inaktiver Patient erhält keine Portal-Einladung.';
export const PORTAL_EMAIL_TAKEN = 'Diese E-Mail-Adresse ist schon als Portal-Login vergeben.';
export const PORTAL_REGISTER_INACTIVE = 'Ein inaktiver Patient kann die E-Mail nicht bestätigen.';

export function portalAccountInviteMail(input: {
  patientName: string;
  url: string;
}): TemplatedMail {
  const greeting =
    input.patientName.trim().length > 0 ? `Guten Tag ${input.patientName.trim()},` : 'Guten Tag,';
  const text = [
    greeting,
    '',
    'die Praxis lädt Sie ins Patientenportal ein.',
    'Über diesen Link bestätigen Sie Ihre E-Mail-Adresse. Der Link gilt sieben Tage und nur einmal:',
    '',
    input.url,
    '',
    'Danach melden Sie sich mit einem Code an, den wir an diese Adresse senden.',
    '',
    'Wenn Sie diese E-Mail nicht erwarten, ignorieren Sie sie.',
  ].join('\n');
  const html = `<p>${escapeHtml(greeting)}</p><p>die Praxis lädt Sie ins Patientenportal ein. Über diesen Link bestätigen Sie Ihre E-Mail-Adresse. Der Link gilt sieben Tage und nur einmal.</p>${mailButton(input.url, 'E-Mail bestätigen')}<p>Danach melden Sie sich mit einem Code an, den wir an diese Adresse senden.</p><p>Wenn Sie diese E-Mail nicht erwarten, ignorieren Sie sie.</p>`;
  return withTemplate(
    { subject: 'Zugang zum Patientenportal', text, html },
    {
      kind: 'portal_invite',
      values: { 'patient.name': input.patientName.trim() },
      action: { url: input.url, label: 'E-Mail bestätigen' },
    },
  );
}

export function portalOtpMail(input: {
  code: string;
  minutes: number;
  debug: boolean;
}): TemplatedMail {
  const note = input.debug
    ? 'Dies ist eine Debug-Ablage. Es wurde keine Mail an die Patientenadresse versendet.'
    : null;
  const text = [
    note,
    `Ihr Code für die Anmeldung im Patientenportal lautet ${input.code}.`,
    `Er gilt ${input.minutes} Minuten und nur einmal.`,
    'Wenn Sie diese E-Mail nicht erwarten, ignorieren Sie sie.',
  ]
    .filter((line): line is string => line !== null)
    .join('\n\n');
  const html = `${note ? `<p>${escapeHtml(note)}</p>` : ''}<p>Ihr Code für die Anmeldung im Patientenportal:</p>${mailCode(input.code, `Er gilt ${input.minutes} Minuten und nur einmal.`)}<p>Wenn Sie diese E-Mail nicht erwarten, ignorieren Sie sie.</p>`;
  return withTemplate(
    {
      subject: input.debug
        ? '[DEBUG] Ihr Anmeldecode für das Patientenportal'
        : 'Ihr Anmeldecode für das Patientenportal',
      text,
      html,
    },
    {
      kind: 'portal_code',
      code: { value: input.code, validity: `Er gilt ${input.minutes} Minuten und nur einmal.` },
      debugNote: note,
    },
  );
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function usablePatientEmail(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 255 && EMAIL.test(trimmed);
}
