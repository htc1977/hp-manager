# Betrieb

Zurück zur [README](../README.md). Der Start mit Docker Compose steht in [installation.md](installation.md). Benutzer und Volume-Rechte (`PUID`, `PGID`) stehen ebenfalls dort. `docker exec` ohne `-u` läuft als root; als App-Benutzer `docker exec -u "$PUID:$PGID"`.

## Sicherung

Datenbank und Daten-Volume gehören zusammen. `config/config.yaml` enthält `secrets.encryptionKey` und `auth.sessionSecret`. Ohne denselben `encryptionKey` lassen sich gespeicherte SMTP- und CalDAV-Passwörter nicht mehr lesen. Eine Sicherung nur der Datenbank oder nur des Volumes reicht nicht.

Die Anwendung während der Dateisicherung stoppen. Den Dump der MariaDB kann man bei laufender Datenbank ziehen.

```bash
docker compose stop app
docker compose exec -T mariadb sh -c 'mariadb-dump -u"$MARIADB_USER" -p"$MARIADB_PASSWORD" --single-transaction --routines --databases "$MARIADB_DATABASE"' > hp-db.sql
docker run --rm -v hp_data:/data -v "$PWD":/backup alpine tar czf /backup/hp-data.tgz -C /data .
docker compose start app
```

`hp_data` ist das Compose-Volume `data` im Projekt `hp`. Ein Bind-Mount sichert man als Verzeichnis, einschließlich `config`, `invoices`, `documents` und `data`. Die SQL-Datei und das Archiv zusammen aufbewahren, getrennt vom NAS.

## Wiederherstellung

Zuerst App und bei Bedarf MariaDB stoppen. Dann Volume und Dump einspielen, danach die App starten. Beim Start spielt die Anwendung ausstehende Migrationen ein. Deshalb Dump und Volume vor dem Start wiederherstellen, nicht danach.

```bash
docker compose stop app
docker run --rm -v hp_data:/data -v "$PWD":/backup alpine sh -c 'find /data -mindepth 1 -delete; tar xzf /backup/hp-data.tgz -C /data'
docker compose exec -T mariadb sh -c 'mariadb -u"$MARIADB_USER" -p"$MARIADB_PASSWORD" "$MARIADB_DATABASE"' < hp-db.sql
docker compose start app
```

Dump und `config/config.yaml` müssen vom selben Zeitpunkt stammen. Ein Dump einer älteren Anwendungsversion wird beim Start auf das aktuelle Schema gebracht. Ein Dump einer neueren Version gehört nicht zu einem älteren Image.

## Auf eine bestimmte Version zurückgehen

Der Lauf `stable` schiebt `:stable` und den Tag der Anwendungsversion, zum Beispiel `:1.0.1`, und legt den Git-Tag `v1.0.1` sowie das GitHub Release `Version 1.0.1` an. Zurück geht man auf genau diesen Image-Tag, nicht auf das wandernde `:stable`.

Vorher Datenbank und Volume sichern. Ist das Schema schon weiter, Dump und Volume derselben Version wiederherstellen. Dann in der `.env`:

```bash
HP_IMAGE=ghcr.io/htc1977/hp-manager:1.0.1
```

```bash
docker compose pull
docker compose up -d
```

Optional das Image zusätzlich am Digest festmachen, den `docker buildx imagetools inspect` zum Tag zeigt. Der Digest bleibt eindeutig, auch wenn ein Tag später fehlen sollte.

## Reverse Proxy und HTTPS

Die Anwendung beendet TLS nicht selbst. HAProxy oder ein anderer Proxy nimmt HTTPS an und reicht HTTP an den Container. In `/config/config.yaml`:

- `app.publicUrl`: öffentliche Adresse ohne Pfad, zum Beispiel `https://praxis.example`. Davon hängen die Links in Passwort-Reset, Portal-Einladung, Anamnese und Rechnungsdownload ab.
- `auth.cookieSecure`: `true`, sobald die Oberfläche über HTTPS kommt. Nur dann setzt die Anwendung `trust proxy` auf 1 und liest `X-Forwarded-Proto` sowie die Absenderadresse aus `X-Forwarded-For`.

Ohne `cookieSecure: true` bleibt `trust proxy` aus. Hinter einem Reverse Proxy sehen dann alle Anfragen die IP des Proxys. Der Zähler von 20 Fehlversuchen je Absenderadresse gilt in diesem Fall für die ganze Praxis, nicht je Browser. Hinter HAProxy deshalb immer `cookieSecure: true` setzen und `X-Forwarded-For` sowie `X-Forwarded-Proto` vom Proxy setzen lassen.

Der Proxy setzt `X-Forwarded-Proto` und `X-Forwarded-For`. `Strict-Transport-Security` setzt der Proxy, die Anwendung sendet den Header nicht. Die übrigen Sicherheits-Header (`Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`) setzt die Anwendung selbst.

## nightly und stable

| Tag        | Wann                                    |
| ---------- | --------------------------------------- |
| `:nightly` | automatisch nach jedem Merge auf `main` |
| `:stable`  | nur manuell                             |

Ohne weitere Einstellung heißt das Image `ghcr.io/<Eigentümer>/<Repository>`, in diesem Repository `ghcr.io/htc1977/hp-manager`. Beide Tags zeigen auf linux/amd64. Der Lauf `stable` schiebt zusätzlich den Tag der Anwendungsversion, zum Beispiel `:1.0.0`.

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

## GitHub Release

Die Anwendungsversion steht in der Root-`package.json`. Nach einem erfolgreichen Image-Push legt `stable` den Git-Tag `vX.Y.Z` auf dem gebauten Commit und das GitHub Release `Version X.Y.Z` an. Die Release Notes kommen aus dem passenden Abschnitt in `CHANGELOG.md`. Fehlt der Abschnitt, erzeugt GitHub die Notes. Das Release ist das aktuelle Release und kein Vorabrelease.

Existiert der Tag oder das Release schon, bricht der Lauf vor dem Image-Push ab. Tag und `:stable` bleiben dann unverändert. Ein erneuter Lauf derselben Version ist weder für das Image noch für das Release vorgesehen. Ist das Image schon veröffentlicht und das Anlegen des Releases fehlgeschlagen, fehlt der Tag noch; dann kann derselbe Lauf erneut starten. Für den nächsten Stable-Lauf die Anwendungsversion erhöhen.
