# Entwicklung

Zurück zur [README](../README.md). Installation mit Docker steht in [installation.md](installation.md).

## Lokale Entwicklung

```bash
pnpm install
pnpm --filter @hp/api exec prisma generate
pnpm dev
```

Die Oberfläche liegt auf `http://127.0.0.1:5173`, die API auf Port 3000. Die API liest `/config/config.yaml`. Fehlt die Datei und das Verzeichnis, gilt [config/config.example.yaml](../config/config.example.yaml). Vor der ersten Anmeldung gelten dieselben Platzhalter wie unter [Erster Login und Seed](installation.md#erster-login-und-seed). Die Sicherheits-Header setzt die API. Die Vite-Oberfläche auf Port 5173 bleibt davon unberührt; maßgeblich ist der gebaute Stand hinter der API.

`GET /api/health` bleibt ohne Anmeldung und ohne Datenbank erreichbar.

## Tests

```bash
pnpm test
```

Die Integrationstests erwarten MariaDB auf `127.0.0.1:3306` und legen je Suite eine eigene Testdatenbank an.

Weitere Prüfungen der CI: `pnpm lint` und `pnpm format:check`.

## Build

```bash
pnpm build
```

Der Befehl baut das Shared-Package, die API und die Oberfläche. Die Oberfläche prüft dabei die TypeScript-Typen.

## Abhängigkeiten mit Dependabot

Dependabot prüft einmal im Monat die npm-Abhängigkeiten des pnpm-Workspaces und die GitHub Actions. Die Konfiguration liegt in [.github/dependabot.yml](../.github/dependabot.yml). Minor- und Patch-Updates kommen in einem gesammelten Pull Request, Major-Updates für npm-Abhängigkeiten ignoriert Dependabot. Die CI läuft auf jedem dieser Pull Requests. Gemergt wird nur von Hand, weil jeder Merge auf `main` sofort ein `nightly`-Image baut.

Ein einzelnes Update überspringt ein Kommentar im Dependabot-Pull-Request, zum Beispiel `@dependabot ignore this dependency`, `@dependabot ignore this major version` oder in einem gesammelten Pull Request `@dependabot ignore vite`.

Sicherheitsupdates schaltet man in den GitHub-Einstellungen des Repositorys unter „Advanced Security“ mit „Dependabot security updates“ ein.
