# Installation

Zurück zur [README](../README.md).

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

Danach `docker compose pull` und `docker compose up -d`. Für das manuell gebaute Image den Tag `stable` oder die Anwendungsversion einsetzen, zum Beispiel `1.0.0`.

Die Compose-Datei ist [docker-compose.yml](../docker-compose.yml), das Muster für eigene Werte [.env.example](../.env.example). Die versionierte Vorlage der Laufzeitkonfiguration ist [config/config.example.yaml](../config/config.example.yaml).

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

Hinter HTTPS `app.publicUrl` auf die öffentliche Adresse setzen und `auth.cookieSecure` auf `true`. Nur dann setzt die Anwendung `trust proxy` auf 1. Ohne `cookieSecure: true` bleibt `trust proxy` aus: Hinter einem Reverse Proxy teilen sich dann alle Anfragen die Proxy-IP, und die Sperre nach 20 Fehlversuchen gilt für die ganze Praxis. `Strict-Transport-Security` setzt der Reverse Proxy, nicht die Anwendung.

## nightly und stable

| Tag        | Wann                                    |
| ---------- | --------------------------------------- |
| `:nightly` | automatisch nach jedem Merge auf `main` |
| `:stable`  | nur manuell                             |

Ohne weitere Einstellung heißt das Image `ghcr.io/<Eigentümer>/<Repository>`, in diesem Repository `ghcr.io/htc1977/hp-manager`. Beide Tags zeigen auf linux/amd64. `stable` veröffentlicht zusätzlich den Tag der Anwendungsversion.

Registry, Repository-Variablen und das manuelle Auslösen der Actions stehen in [betrieb.md](betrieb.md).
