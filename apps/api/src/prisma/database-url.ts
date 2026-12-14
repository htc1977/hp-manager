import type { DatabaseConfig } from '@onex/shared';

/** Baut die Prisma-URL aus der YAML-Konfiguration. Passwort und Benutzer werden kodiert. */
export function databaseUrl(database: DatabaseConfig): string {
  const user = encodeURIComponent(database.user);
  const password = encodeURIComponent(database.password);
  const name = encodeURIComponent(database.database);
  return `mysql://${user}:${password}@${database.host}:${database.port}/${name}`;
}

export function redactSecrets(message: string, secrets: readonly string[]): string {
  let redacted = message;
  for (const secret of secrets) {
    if (secret.length === 0) continue;
    redacted = redacted.split(secret).join('***');
    const encoded = encodeURIComponent(secret);
    if (encoded !== secret) {
      redacted = redacted.split(encoded).join('***');
    }
  }
  return redacted;
}
