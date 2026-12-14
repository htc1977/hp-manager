# hp-manager

Patientenverwaltung für Heilpraktiker. Fachliche Regeln stehen in [SPEC.md](SPEC.md).

## Start

```bash
pnpm install
pnpm --filter @hp/api exec prisma generate
pnpm dev
```

Die Oberfläche liegt auf `http://127.0.0.1:5173`, die API auf Port 3000. Die API liest `/config/config.yaml`. Fehlt die Datei und das Verzeichnis, gilt `config/config.example.yaml`.

Vor der ersten Anmeldung die Platzhalter in der Konfiguration ersetzen: Datenbank, `secrets.encryptionKey` und `auth.sessionSecret`. Solange das Session-Geheimnis `CHANGE_ME` enthält, gelingt keine Anmeldung. Ein Benutzer mit Passwort `CHANGE_ME` wird nicht angelegt. Der erste Start spielt die Migrationen ein und legt die Praxis sowie die Rollen an, wenn noch keine Praxis existiert. Konten aus `auth.users` werden einmal übernommen, solange die Benutzertabelle leer ist.

`GET /api/health` bleibt ohne Anmeldung und ohne Datenbank erreichbar.

## Tests

```bash
pnpm test
```

Die Integrationstests erwarten MariaDB auf `127.0.0.1:3306` und legen je Suite eine eigene Testdatenbank an.
