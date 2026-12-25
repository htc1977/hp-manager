/** Übersetzt technische SMTP-Fehler in eine Meldung für die Praxis. */
export function smtpFailureText(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const text = raw.replace(/\s+/g, ' ').trim();
  if (/wrong version number|ssl3_get_record|tls_validate_record_header/i.test(text)) {
    return 'Die Verschlüsselung passt nicht zum Port. Port 465 nutzt TLS von Beginn an, Port 25 und 587 STARTTLS.';
  }
  if (/STARTTLS/i.test(text) && /unavailable|not available|required/i.test(text)) {
    return 'Der Mailserver bietet kein STARTTLS an. Bitte die SMTP-Einstellungen prüfen.';
  }
  if (/ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|connect/i.test(text)) {
    return 'Der Mailserver ist nicht erreichbar oder falsch eingestellt. Bitte die SMTP-Einstellungen prüfen.';
  }
  if (/Invalid login|authentication|535|534/i.test(text)) {
    return 'Die Anmeldung am Mailserver ist fehlgeschlagen. Bitte Benutzer und Passwort prüfen.';
  }
  if (/SMTP-Zugang ist nicht eingerichtet|SMTP-Passwort/i.test(text)) {
    return text;
  }
  return 'Der Mailserver ist nicht erreichbar oder falsch eingestellt. Bitte die SMTP-Einstellungen prüfen.';
}
