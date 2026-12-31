# AGENTS.md

Dauerhafter Kontext für neue Chats an der Heilpraktiker Praxisverwaltung. Fachliche Regeln stehen in [SPEC.md](SPEC.md). Diese Datei wiederholt sie nicht.

## Projektziel

Die Anwendung unterstützt Heilpraktiker und ihre Assistenten bei der Verwaltung von Patienten, Terminen, Behandlungen, Rechnungen, Rezepten und Dokumenten. Patienten erhalten ein Portal. Zielbild ist [SPEC.md](SPEC.md).

Es handelt sich um ein Greenfield-Projekt. Es gibt keine Altdaten und keine Migration. Die Anwendung startet mit leerer Datenbank und dem Seed.

## Maßgebliche Quelle

- [SPEC.md](SPEC.md) ist die fachliche Quelle. Der aktuelle Stand ist **Spec 0.47**.
- Weicht Code von der Spec ab, gilt die Spec. Eine bewusste Änderung wird zuerst in der Spec beschrieben, im Changelog eingetragen und mit einer höheren Spec-Version versehen.
- Spec-Version und Anwendungsversion sind unabhängig. Die Anwendung folgt Semantic Versioning. Die erste produktive Version ist **1.0.0**. Jede veröffentlichte Anwendungsversion bekommt einen Eintrag in `CHANGELOG.md`.

## Technischer Stack

Getroffene Entscheidungen, nicht neu verhandeln:

- Monorepo mit pnpm-Workspaces. API in NestJS (TypeScript), Oberfläche in React mit Vite und TypeScript, gemeinsame Typen in einem Shared-Package.
- Eine Anwendung in Docker. Ein Volume für die Daten mit Unterverzeichnissen (z. B. `/config`, `/invoices`, `/documents`, `/data`). Das Image setzt `TZ=Europe/Berlin`.
- Neue Datenbank MariaDB, `utf8mb4`, echte Fremdschlüssel. Schema und Migration unter `apps/api/prisma`, Provider MySQL. Geldbeträge sind Dezimalwerte, keine binären Gleitkommazahlen.
- Laufzeitkonfiguration in `/config/config.yaml`: Anwendung, Datenbank, Verschlüsselungsschlüssel, Session-Geheimnis und Gültigkeit der Anmeldung. SMTP liegt in der Datenbank; Passwörter sind mit dem Schlüssel aus der Konfiguration verschlüsselt. Benutzerkonten liegen in der Datenbank. Die versionierte Vorlage ist `config/config.example.yaml`. Fehlt `/config/config.yaml` und ist `/config` vorhanden, wird die Vorlage dorthin kopiert. Eine vorhandene Datei wird nicht überschrieben.
- Keine Secrets über Umgebungsvariablen und keine Produktiv-Zugangsdaten in der Beispielkonfiguration. Keine Passwörter in der Oberfläche.
- Anmeldung ist eine serverseitige Session (HttpOnly-Cookie). Staff-Konten und Patientenportal-Konten sind getrennt. `GET /api/health` bleibt ohne Anmeldung und ohne Datenbank.

## Wiederverwendung technischer Bausteine

Technische Patterns und Implementierungsdetails für Mailversand, PDF-Erzeugung (inkl. Briefbogen, Schriften, GiroCode, ZUGFeRD), Auth/Session, sicherem Download-Link, Debug-Modus, Sidebar-Layout, Schiebereglern mit Sofortspeicherung, AuditEvent, Docker-Setup und ähnlichen Bausteinen sollen aus dem öffentlichen Repository https://github.com/htc1977/oim als Vorlage und Referenz dienen.

- Lade bei Bedarf die relevanten Dateien oder Module direkt aus diesem Repository herunter und verwende sie als Referenz.
- Übernimm nur die technischen Bausteine, die hier benötigt werden. Fachregeln kommen ausschließlich aus dieser SPEC.
- Es gibt keine Altdaten-Migration und keine Übernahme von Domains, Hostings, Mailtraffic oder ähnlichen dortigen fachlichen Modulen.
- Erfinde die Logik für die genannten technischen Bereiche nicht neu, wenn sie im Referenz-Repository bereits existiert.

## Implementierungsstand

Das Monorepo-Grundgerüst steht: pnpm-Workspaces, NestJS-API, React/Vite, Shared-Package, Docker, Prisma/MariaDB, `config/config.example.yaml` und `GET /api/health`. Die Staff-Anmeldung, die Benutzerverwaltung und das Grundlayout sind angebunden. Die technische Kennung ist `hp`, der Anzeigename Praxisverwaltung. Patientenstammdaten sind gebaut: Liste, Suche, Pagination, Detail, Anlegen, Ändern, Aktivieren und Deaktivieren, AuditEvent. Sitzungsnotizen sind gebaut: Anlegen, Ändern, Löschen, Markdown-Ansicht, Status nicht abgerechnet oder abgerechnet, Liste am Patienten und Übersicht mit Filter. Termine sind gebaut: Anlegen, Ändern, CalDAV-Abgleich, Erkennung externer Verschiebung und Löschung, Aufgabe und Bestätigung. Die Terminanlage von der Patientenseite wählt den Patienten vor und zeigt eine Wochenansicht mit Konfliktanzeige. Anamnese-Bögen sind gebaut: Vorlagen unter Administration mit frei definierbaren Feldern, Ausfüllen und Ändern am Patienten, Aktivieren und Deaktivieren, AuditEvent. Eine Vorlage kann einem Patienten zugewiesen werden. Der Patient füllt sie im Portal aus, mit sofortigem Speichern und einer Version je „Anamnese beendet“. Therapiepläne sind gebaut: Anlegen, Ändern, Zuordnung zu einem Patienten, Liste auf der Detailseite, AuditEvent. Rechnungen sind gebaut: Ausstellung mit Positionen aus Sitzungsnotizen, PDF, YAML, Mail oder Debug-Ablage, Download mit Code und manuelle Zahlungserinnerungen. Das Patientenportal ist gebaut: Anmeldung per Einmalcode, Einladung zur E-Mail-Bestätigung, eigene Termine, Rechnungen und freigegebene Dokumente. Vorlagen für Briefe, Atteste, Einverständnisse und Rezepte sind gebaut: Pflege unter Administration, PDF am Patienten, unveränderter Stand alter Dokumente, Rezepte und Upload mit Portal-Freigabe, AuditEvent. Statistiken mit Grafiken, Einwilligungen, das Audit der Aktenzugriffe, das Löschkonzept und die drei Rollen sind gebaut. Praxis-Logo, App-Icon und Anwendungsname sind gebaut. Das Rechnungslayout mit Briefbogen, Maßen, Formatgröße, Live-Vorschau, Nummernkreis und Schrift-Upload ist gebaut und liegt unter Briefpapier. Briefpapier für Briefe, Atteste, Einverständnisse und Rezepte mit Formatgröße, Abständen und einstellbaren Bausteinen ist gebaut. Schriften liegen auf einer eigenen Seite. Datenschutz steht unter Administration. Datei-Uploads laufen über Drop-Flächen. PDF, Text und Markdown lassen sich im Browser anzeigen. Die Dokumentliste der Akte ist eine Tabelle, im Portal zeigt sie, wo möglich, eine Vorschau. Einwilligungen lassen sich von Administrator und Heilpraktiker löschen. Mitarbeiter-OTP ist gebaut: Aktivierung im Profil per Authenticator-App oder E-Mail, Abfrage beim Login, verschlüsseltes Geheimnis, `DISABLE_OTP=true` als globaler Notschalter. Termineinstellungen sind gebaut: Standardlänge neuer Termine, Erinnerungszeitraum in Tagen und Kalenderzeiten je Wochentag, Speichern je Abschnitt. Der Erinnerungs-Job versendet E-Mails an bestätigte Termine zum eingestellten Kalendertag. Der CalDAV-Abgleich liest Windows-Zeitzonen, importiert fremde Kalendereinträge nur lesend und begrenzt vergangene Termine über einen Rückblick-Zeitraum. Sitzungen lassen sich pauschal oder nach Zeit und zu mehreren auf einer Rechnung abrechnen. Erscheinungsbild speichert die Oberflächenfarben. Die Patienten-Detailseite teilt die Inhalte in Tabs. Vorlagen verwenden deutsche Platzhalter. Der Containerstart spielt ausstehende Migrationen ein und sät Praxis und Rollen, wenn noch keine Praxis existiert. Passwort-Reset-Links nutzen `app.publicUrl`. Fehlversuche der Anmeldung und das Neuanfordern von Portal-Codes sind begrenzt. Alle Antworten tragen Sicherheits-Header.

## Fachliche Leitplanken

Ausführlich in der Spec. Diese Grenzen nicht still verschieben:

- Eine Praxis (kein Multi-Mandant in der ersten Version).
- Rechnungen können Positionen und Zeiten aus Sitzungsnotizen übernehmen. Sitzungen haben einen Status „nicht abgerechnet“.
- Heilbehandlungen sind umsatzsteuerfrei (§ 4 Nr. 14 Buchst. a UStG). Einzelne Positionen können trotzdem MwSt. ausweisen (z. B. Waren oder nicht-therapeutische Leistungen). Standard ist keine MwSt.
- Termine werden per CalDAV mit bestehenden Kalendern synchronisiert. Externe Änderungen (Verschiebung/Löschung) werden erkannt und dem Benutzer zur Bestätigung vorgelegt, bevor Erinnerungen angepasst werden.
- Patientenportal ist getrennt von Staff-Accounts und voll responsive.
- Debug-Modus für Rechnungen, Mails und Patientenlogins ist zwingend vorhanden.
- DSGVO-Features (Einwilligungen, Audit-Logs, Löschkonzept) sind Teil des Kerns.

## Gestaltungsregeln

Grundlage ist `apps/web/src/index.css`. Keine Einzelfixes je Seite und keine Inline-Abstände. Gemeinsame Bausteine für Seitenkopf, Bereiche, Listen, Formularaktionen und Auswahlgruppen liegen in `apps/web/src/components/page-layout.tsx`, die Beschriftungen in `apps/web/src/components/labels.ts`.

### Seitenaufbau

- Jede Seite beginnt mit `.page-head` (`PageHead`). Darunter liegen 20 px Abstand (`--section-gap`).
- Der Zurück-Pfeil ist `BackButton` und heißt überall „Zurück“.
- Jeder Abschnitt ist ein `.panel` mit `<h2>` im Bereich (`Panel`), auch wenn die Seite nur einen Abschnitt hat. Ausgenommen sind der Kalender sowie Kennzahlkarten und Statistik auf Startseite und Patientenübersicht. Die Gesamtlisten der Patienten, Sitzungen und Rechnungen stehen ebenfalls in einem `Panel` und haben die Spalte „Aktionen“. „Sitzung anlegen“ fehlt in der globalen Sitzungsliste, weil eine Sitzung immer zu einem Patienten gehört und in der Akte angelegt wird. Aktionen im Kopf des Bereichs stehen rechts in `.head-actions`.
- Anlegen heißt „<Objekt> anlegen“. Ausnahmen sind „Rechnung erstellen“, „Dokument erstellen“, „Rezept erstellen“ und „Einwilligung erfassen“. Die Beschriftungen kommen aus `CREATE_LABELS` und gelten auch für Schnellaktionen und Seitentitel. Der primäre Button (`CreateAction`) steht oben rechts im Seitenkopf bzw. im Kopf des Bereichs, auch bei leerer Liste. Der Leerzustand wiederholt ihn nicht.
- Listen der Patientenakte, der Administration und die Gesamtlisten sind Tabellen (`ListTable`) mit der Spalte „Aktionen“ rechts (`RowActions`). Ein Klick auf Zeile oder Namen öffnet den Eintrag. Zeilenaktionen sind Symbole mit Tooltip und `aria-label` (`IconAction`, `IconLink`, `OpenAction`, `DangerAction`). Gibt es keine eigene Aktion, steht dort „Öffnen“. Reine Protokolle und Listen, in denen die Rolle nichts tun darf, haben keine Aktionsspalte.
- Anlegeformulare haben „Abbrechen“ direkt links neben dem Absenden und speichern mit „Anlegen“, Rechnungen mit „Ausstellen“ (`FormActions`). „Abbrechen“ auf einer Anlegeseite führt zurück zum Ursprung (`useCancelTo`). In Formularen unter einer Liste leert es die Eingaben. Uploads behalten „Hochladen“.
- Bearbeiten speichert mit „Speichern“ unten rechts in `.form-actions` (`FormActions`). Ohne Änderungen ist der Button deaktiviert. Schalter speichern sofort.
- Felder einer Zeile sind gleich breit und bündig (`.form-grid.even`, `.form-row`; `.three` für drei Spalten). `.field-full` nutzt die ganze Zeile. Auf schmalen Displays stehen alle Felder gleich breit untereinander.
- Auswahlgruppen (`ChoiceGroup`) nutzen denselben Stil wie Tabs.

### Patientenakte

- Jeder Tab beginnt mit einem `Panel` samt `<h2>`, Anlege-Button oben rechts und Tabelle mit Spalte „Aktionen“. Bei Dokumenten, Rezepten und Einwilligungen steht die Liste über dem Formular, der Button im Kopf springt dorthin. Nach dem Anlegen ist das Formular leer.
- Detailseiten zeigen Inhalt und „Änderungen“ (`AuditPanel`) in eigenen Bereichen. Bestehende Einträge öffnen als Leseansicht (`RecordPanel`) mit dem sekundären „Bearbeiten“ oben rechts. Löschen und weitere Aktionen stehen unten in `.form-actions`. Anlegeseiten haben eine Überschrift im Bereich.
- Die Pfadnavigation lautet „Patienten / <Patientenname>“ (`useRecordTrail`, `apps/web/src/patients/record-trail.tsx`). Der Name führt in den Tab, aus dem die Seite geöffnet wurde. Links aus der Akte geben diesen Tab über `OriginProvider` und `OriginLink` mit. Aus einer Gesamtliste geöffnete Termin- und Rechnungsseiten führen zurück zu dieser Liste.

### Allgemein

- Abstände kommen aus `--space-1` bis `--space-8`. Abschnitte stehen in `.sections` (`--section-gap`), Inhalte darin in `.stack` (`--stack-gap`).
- Jeder inhaltliche Abschnitt ist ein `.panel` mit `<h2>` und gleichmäßigem `--panel-pad`.
- Eingaben, Auswahlfelder und Buttons teilen `--control-height` (38 px).
- Buttons: `.button` primär, `.button.ghost` sekundär, `.button.danger-ghost` für Löschen und Entfernen neben anderen Aktionen, `.button.danger` nur für Bestätigungen und abgesetzte Gefahrenbereiche. Speichern steht rechts in `.form-actions`. Zeilenaktionen stehen in `.row-actions` unter der Spalte „Aktionen“.
- Löschen und Zurücksetzen auf Standard nur mit Bestätigungsdialog. Auslöser und Bestätigung kommen aus `apps/web/src/components/danger-action.tsx` (`DangerAction`, für Formulare und eigene Dialoge `DangerButton` und `useDangerConfirm`) und nutzen die Farbe „Löschaktionen“.
- In Listen, Tabellenzeilen und Karten ist der Auslöser ein Mülleimer-Symbol mit Tooltip, `aria-label` und 38 px Klickfläche. Auf Detailseiten, in Formularen und in Dialogen steht der Mülleimer vor dem Text.
- „Löschen“ gilt für gespeicherte Daten, „Entfernen“ für Zeilen in ungespeicherten Formularen. Nur eine leere, unberührte Rechnungsposition darf ohne Rückfrage verschwinden. „Löschung vormerken“, „Löschlauf starten“, „Stornieren“, „Absagen“, „Zurücksetzen“ und „Verwerfen“ behalten ihren Text im Gefahrenstil. Abmelden, „Vormerkung aufheben“, „Einladung erneut senden“, „Filter zurücksetzen“ und Einstellungsschalter bleiben neutral.
- Bestätigungsdialoge: Titel als Frage, betroffenes Objekt und Folge im Text, × im Kopf, dann „Abbrechen“ und Bestätigung. Der erste Fokus liegt auf „Abbrechen“ (`openConfirmDialog`). Escape und „Abbrechen“ ändern nichts.
- Aktionen, die E-Mails versenden, sind sekundär und fragen vorher nach. Der Dialog nennt, was versendet wird, und soweit möglich die Anzahl der betroffenen Empfänger oder Termine.
- Fehler- und Gefahrenfarben kommen aus `--color-danger-text` und den daraus abgeleiteten Flächen. Keine festen Rottöne.
- Farben kommen aus dem Erscheinungsbild. Kontrastfarben leitet `apps/web/src/layout/contrast.ts` ab: mindestens 4,5:1 für Text, 3:1 für Bedienelemente.
- Formulare mit „Speichern“ nutzen `useFormGuard` oder `useUnsavedChanges`. Vor dem Weiterleiten nach dem Speichern `useReleaseUnsaved` aufrufen.

## Arbeitsweise

Jeder neue fachliche Prompt startet in einem neuen Chat. `@SPEC.md` und `@AGENTS.md` werden angehängt. Eine lange Einleitung ist nicht nötig; diese Datei trägt den Kontext. Fachliche Regeln kommen aus der Spec, nicht aus dem Chat-Verlauf.

1. Vor einer fachlichen Änderung [SPEC.md](SPEC.md) lesen, insbesondere Scope, Datenmodell und den betroffenen Ablauf.
2. Spec zuerst anpassen, wenn sich eine Regel ändert. Changelog und Spec-Version mitziehen.
3. Keine stillen Abweichungen an den Leitplanken oben.
4. Bei technischen Bausteinen (Mail, PDF, Auth, UI-Patterns, Debug) den entsprechenden Code aus https://github.com/htc1977/oim als Referenz herunterladen und nutzen.
5. Fachregeln kommen aus der Spec. Nicht nachbauen: Altdaten-Migration, Domains, Hostings, Mailtraffic, Lieferanten, Artikel oder andere fachliche Module aus dem Referenz-Repository, die hier nicht im Scope sind.
6. Jeder ausgerollte Pull Request erhöht die Anwendungsversion. Ab 1.0.0 gilt Patch für Fehlerbehebungen, Minor für neue Funktionen und Major für inkompatible Änderungen. Die Nummer steht nur in der Root-`package.json`. Workspace-Pakete und die Anzeige unter „Abmelden“ folgen ihr. Der Eintrag in `CHANGELOG.md` steht neueste zuerst, trägt das Datum und nennt die geschlossenen Issues. Der manuelle Lauf `stable` prüft zuerst, dass Tag `vX.Y.Z` und das zugehörige GitHub Release noch fehlen, schiebt danach das Image `:stable` und `:X.Y.Z` und legt erst dann Tag und Release `Version X.Y.Z` auf dem gebauten Commit an. Existiert Tag oder Release bereits, bricht der Lauf vor dem Image-Push ab; ein erneuter Lauf derselben Version ist nicht vorgesehen. Reine Dependabot-PRs sind von Versionssprung und Changelog-Eintrag ausgenommen. Sie werden im Changelog des nächsten regulären Releases kurz mit erwähnt.
