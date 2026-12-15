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
}): { subject: string; text: string; html: string } {
  const greeting =
    input.patientName.trim().length > 0 ? `Guten Tag ${input.patientName.trim()},` : 'Guten Tag,';
  const text = [
    greeting,
    '',
    `die Praxis hat Ihnen den Anamnese-Bogen „${input.templateName}“ zugewiesen.`,
    'Über diesen Link melden Sie sich einmalig im Patientenportal an und füllen den Bogen aus.',
    'Der Link gilt sieben Tage:',
    '',
    input.url,
    '',
    'Wenn Sie diese E-Mail nicht erwarten, ignorieren Sie sie.',
  ].join('\n');
  const html = `<p>${escapeHtml(greeting)}</p><p>die Praxis hat Ihnen den Anamnese-Bogen „${escapeHtml(input.templateName)}“ zugewiesen. Über diesen Link melden Sie sich einmalig im Patientenportal an und füllen den Bogen aus. Der Link gilt sieben Tage:</p><p><a href="${escapeHtml(input.url)}">${escapeHtml(input.url)}</a></p><p>Wenn Sie diese E-Mail nicht erwarten, ignorieren Sie sie.</p>`;
  return { subject: 'Ihr Anamnese-Bogen', text, html };
}

export function portalPageBase(value: string): boolean {
  return /^https?:\/\/[^/\s]+(?::\d+)?$/i.test(value);
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function usablePatientEmail(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 255 && EMAIL.test(trimmed);
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
