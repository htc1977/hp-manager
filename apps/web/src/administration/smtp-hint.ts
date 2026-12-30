import type { SmtpSettingsView } from '@hp/shared';

/** Dieselbe Zieladresse wie die API: gespeicherte Absenderadresse, sonst der Benutzer. */
export function smtpTestRecipient(stored: Pick<SmtpSettingsView, 'fromAddress' | 'user'>): string {
  return stored.fromAddress.trim() || stored.user.trim();
}

export function smtpTestHint(
  stored: Pick<SmtpSettingsView, 'fromAddress' | 'user'>,
  dirty: boolean,
): string {
  const recipient = smtpTestRecipient(stored);
  const target = recipient
    ? `Die Testmail geht an ${recipient}.`
    : 'Die Testmail geht an die gespeicherte Absenderadresse, ohne sie an den gespeicherten Benutzer.';
  const basis = dirty
    ? 'Es gibt ungespeicherte Änderungen. „Verbindung prüfen“ und „Testmail senden“ nutzen weiter den gespeicherten Stand.'
    : '„Verbindung prüfen“ und „Testmail senden“ nutzen den gespeicherten Stand.';
  return `${target} ${basis}`;
}
