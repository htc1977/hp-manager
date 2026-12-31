# Betrieb

Zurück zur [README](../README.md). Der Start mit Docker Compose steht in [installation.md](installation.md).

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
