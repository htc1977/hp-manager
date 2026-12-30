# hp-manager

Patientenverwaltung für Heilpraktiker. Fachliche Regeln stehen in [SPEC.md](SPEC.md).

## Voraussetzungen

- Docker Engine und Docker Compose v2
- freier Port 3000 auf dem Rechner, oder ein anderer Port über `HP_PORT`

Zum Ziehen eines fertigen Images aus der GitHub Container Registry braucht das Paket Zugriff. Ist es privat, einmal `docker login ghcr.io` ausführen. Das Token bleibt auf dem Rechner und kommt nicht ins Repository.

## Start

```bash
docker compose up -d
```

Die Oberfläche liegt auf `http://127.0.0.1:3000`. `GET /api/health` antwortet ohne Anmeldung und ohne Datenbank.

Der erste Start baut das Image lokal (`hp-manager:local`), legt ein Daten-Volume mit den Unterverzeichnissen `config`, `invoices`, `documents` und `data` an und startet MariaDB. Die Anwendung verwendet sie als `/config`, `/invoices`, `/documents` und `/data`. Die Datenbankdateien liegen in einem eigenen Volume und sind nicht nach außen veröffentlicht. Das Image setzt `TZ=Europe/Berlin`.

Eigene Werte, ohne sie einzuchecken:

```bash
cp .env.example .env
```

In der `.env` die Passwörter und optional `HP_IMAGE` und `HP_PORT` setzen, danach erneut `docker compose up -d`. Ein `$` in einem Wert steht in der `.env` als `$$`. Die Anwendung schreibt den Datenbankzugang nur beim ersten Anlegen von `/config/config.yaml`. Eine vorhandene Datei bleibt unverändert.

`DISABLE_OTP=true` in der Umgebung des App-Containers schaltet die OTP-Abfrage beim Mitarbeiter-Login ab. Bestehende Sitzungen bleiben gültig. Fehlt die Variable, verlangt die Anmeldung wieder den Code, sobald OTP am Konto aktiv ist. Das Patientenportal bleibt davon unberührt.

Ein veröffentlichtes Image statt des lokalen Baus:

```bash
# in der .env
HP_IMAGE=ghcr.io/htc1977/hp-manager:nightly
```

Danach `docker compose pull` und `docker compose up -d`. Für das manuell gebaute Image den Tag `stable` einsetzen.

## Erster Login und Seed

Der erste Start mit erreichbarer Datenbank spielt die Migrationen ein. Fehlt die Praxis, legt der Seed die Praxis und die Rollen an.

Die Anmeldung bleibt aus, solange `auth.sessionSecret` den Text `CHANGE_ME` enthält. Ein Benutzer mit dem Passwort `CHANGE_ME` wird nicht angelegt. Vor dem ersten Login die kopierte Konfiguration anpassen:

```bash
docker compose cp app:/config/config.yaml config/config.yaml
```

In `config/config.yaml`, die nicht eingecheckt wird:

- `secrets.encryptionKey` setzen, mindestens 16 Zeichen, ohne `CHANGE_ME`
- `auth.sessionSecret` setzen, mindestens 16 Zeichen, ohne `CHANGE_ME`
- unter `auth.users` das Passwort von `admin` setzen, nicht `CHANGE_ME`

```bash
docker compose cp config/config.yaml app:/config/config.yaml
docker compose restart app
```

Solange die Benutzertabelle leer ist, übernimmt der Neustart das Konto einmal. Danach ist die Liste in der Konfiguration wirkungslos. Anmeldung mit dem Benutzernamen `admin` und dem gesetzten Passwort. `cookieSecure` bleibt `false`, solange der Dienst über HTTP erreichbar ist.

## nightly und stable

| Tag        | Wann                                    |
| ---------- | --------------------------------------- |
| `:nightly` | automatisch nach jedem Merge auf `main` |
| `:stable`  | nur manuell                             |

Ohne weitere Einstellung heißt das Image `ghcr.io/<Eigentümer>/<Repository>`, in diesem Repository `ghcr.io/htc1977/hp-manager`. Beide Tags zeigen auf linux/amd64.

Eine andere Registry setzt man in den Repository-Variablen, nicht in Dateien:

- `CONTAINER_REGISTRY`: Host, Standard `ghcr.io`
- `CONTAINER_IMAGE`: Name ohne Host, Standard der Repository-Name in Kleinbuchstaben
- `REGISTRY_USERNAME`: Benutzer, Standard der auslösende GitHub-Account

Für eine andere Registry als ghcr.io das Secret `REGISTRY_PASSWORD` hinterlegen. Fehlt es, nutzt der Lauf `GITHUB_TOKEN`. Das reicht für die GitHub Container Registry. Werte von Secrets stehen nicht im Repository.

## Actions manuell auslösen

1. Das Repository auf GitHub öffnen.
2. Den Reiter Actions öffnen.
3. Links `nightly` oder `stable` wählen.
4. `Run workflow` ausführen, Branch `main`.

`nightly` startet zusätzlich von selbst bei jedem Push auf `main`, also nach jedem Merge. `stable` startet nur über `Run workflow`. Der Lauf baut das Image und schiebt es mit dem passenden Tag.

## Lokale Entwicklung

```bash
pnpm install
pnpm --filter @hp/api exec prisma generate
pnpm dev
```

Die Oberfläche liegt auf `http://127.0.0.1:5173`, die API auf Port 3000. Die API liest `/config/config.yaml`. Fehlt die Datei und das Verzeichnis, gilt `config/config.example.yaml`. Vor der ersten Anmeldung gelten dieselben Platzhalter wie unter Erster Login und Seed.

`GET /api/health` bleibt ohne Anmeldung und ohne Datenbank erreichbar.

## Tests

```bash
pnpm test
```

Die Integrationstests erwarten MariaDB auf `127.0.0.1:3306` und legen je Suite eine eigene Testdatenbank an.

## Abhängigkeiten mit Dependabot

Dependabot prüft einmal im Monat die npm-Abhängigkeiten des pnpm-Workspaces und die GitHub Actions. Die Konfiguration liegt in `.github/dependabot.yml`. Minor- und Patch-Updates kommen in einem gesammelten Pull Request, Major-Updates einzeln oder als Gruppe zusammengehöriger Pakete. Die CI läuft auf jedem dieser Pull Requests. Gemergt wird nur von Hand, weil jeder Merge auf `main` sofort ein `nightly`-Image baut.

Ein einzelnes Update überspringt ein Kommentar im Dependabot-Pull-Request, zum Beispiel `@dependabot ignore this dependency`, `@dependabot ignore this major version` oder in einem gesammelten Pull Request `@dependabot ignore vite`.

Sicherheitsupdates schaltet man in den GitHub-Einstellungen des Repositorys unter „Advanced Security“ mit „Dependabot security updates“ ein.

## Lizenz

© 2026 Christian Frey. Die Anwendung steht unter der GNU Affero General Public License, Version 3 (AGPL-3.0-only). Den vollständigen Text enthält [LICENSE](LICENSE).
