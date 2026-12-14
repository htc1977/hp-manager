# hp-manager

Praxisverwaltung für Heilpraktiker. Fachliche Regeln stehen in [SPEC.md](SPEC.md).

Monorepo mit pnpm: NestJS-API in `apps/api`, React/Vite in `apps/web`, gemeinsame Typen in `packages/shared`.

## Entwicklung

Node 22 und pnpm 10. Die Datenbank ist MariaDB mit `utf8mb4` und echten Fremdschlüsseln. Zugangsdaten stehen in der Konfiguration, nicht in Umgebungsvariablen.

```bash
pnpm install
pnpm dev
```

- API: <http://127.0.0.1:3000/api/health>
- Oberfläche: <http://127.0.0.1:5173>

Liegt `/config/config.yaml` nicht und fehlt auch das Verzeichnis `/config`, liest der Prozess `config/config.example.yaml`. Eine vorhandene Datei wird nicht überschrieben. Ist die Datenbank nicht erreichbar, startet der Prozess trotzdem. `GET /api/health` braucht keine Anmeldung und keine Datenbank.

Für eine erreichbare Datenbank die Platzhalter in der Konfiguration ersetzen und die Datenbank so anlegen:

```sql
CREATE DATABASE onex CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

Der Start spielt ausstehende Migrationen ein und ruft den Seed auf. Der Seed ist ein Platzhalter und schreibt noch keine Praxisstammdaten.

```bash
pnpm test
pnpm build
pnpm db:seed
```

## Docker

Ein Image, Zeitzone `Europe/Berlin`. Volumes für `/config`, `/invoices`, `/documents` und `/data`. Die Datenbank bleibt außerhalb des Compose-Stacks und wird über `/config/config.yaml` angebunden.

```bash
docker compose up --build
```

Beim ersten Start kopiert der Container `config/config.example.yaml` nach `/config/config.yaml`, wenn die Datei fehlt.
