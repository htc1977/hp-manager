import type { MailTemplateKind } from '@hp/shared';
import { appointmentReminderMail } from '../appointments/appointment-reminder-mail';
import { passwordResetMail } from '../auth/password';
import { STAFF_OTP_MINUTES, staffOtpMail } from '../auth/staff-otp';
import { downloadCodeMail } from '../download/download-mail';
import { DOWNLOAD_CODE_TTL_MS } from '../download/download-rules';
import { cancellationMail, invoiceMail, reminderMail } from '../invoices/invoice-mail';
import { portalAccountInviteMail, portalInviteMail, portalOtpMail } from '../portal/portal-mail';
import { PORTAL_OTP_MINUTES } from '../portal/portal-otp';
import type { TemplatedMail } from './mail-template';
import { smtpTestMail } from './smtp-mailer';

const BASE = 'https://praxis.example';
const patientName = 'Erika Mustermann';
const code = '123456';
const invoice = {
  patientName,
  number: '2026-0042',
  issuedOn: '2026-11-02',
  dueOn: '2026-11-16',
  title: 'Behandlung im Oktober',
  grossAmount: '120.00',
  url: `${BASE}/rechnung/beispiel`,
};

const SAMPLES: Record<MailTemplateKind, () => TemplatedMail> = {
  invoice: () => invoiceMail(invoice),
  invoice_cancellation: () =>
    cancellationMail({
      ...invoice,
      number: '2026-0043',
      issuedOn: '2026-11-05',
      grossAmount: '-120.00',
      cancellation: {
        originalNumber: invoice.number,
        originalIssuedOn: invoice.issuedOn,
        reason: null,
      },
    }),
  payment_reminder: () => reminderMail(invoice),
  download_code: () =>
    downloadCodeMail({ code, minutes: DOWNLOAD_CODE_TTL_MS / 60_000, debug: false }),
  appointment_reminder: () =>
    appointmentReminderMail({
      patientName,
      title: 'Erstgespräch',
      startsAt: new Date('2026-11-10T09:30:00Z'),
      location: 'Behandlungsraum 1',
    }),
  anamnesis_invite: () =>
    portalInviteMail({
      patientName,
      templateName: 'Erstanamnese',
      url: `${BASE}/portal/anmelden?token=beispiel`,
    }),
  portal_invite: () =>
    portalAccountInviteMail({ patientName, url: `${BASE}/portal/einladung?token=beispiel` }),
  portal_code: () => portalOtpMail({ code, minutes: PORTAL_OTP_MINUTES, debug: false }),
  staff_code: () => staffOtpMail({ code, minutes: STAFF_OTP_MINUTES, debug: false }),
  password_reset: () => passwordResetMail(`${BASE}/passwort-zuruecksetzen?token=beispiel`),
  smtp_test: () => smtpTestMail(),
};

/** Mail mit Beispieldaten für die Vorschau. */
export function sampleMail(kind: MailTemplateKind): TemplatedMail {
  return SAMPLES[kind]();
}
