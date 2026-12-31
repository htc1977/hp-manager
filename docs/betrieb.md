# Betrieb

Zurück zur [README](../README.md). Der Start mit Docker Compose steht in [installation.md](installation.md).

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
