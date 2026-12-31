# Praxisverwaltung

Die Praxisverwaltung unterstützt eine Heilpraktiker-Praxis bei Patienten, Terminen, Behandlungen, Rechnungen, Rezepten und Dokumenten. Patientinnen und Patienten nutzen ein eigenes Portal.

Die Anwendung gilt für eine Praxis. Fachliche Regeln stehen in [SPEC.md](SPEC.md). Änderungen der veröffentlichten Versionen stehen in [CHANGELOG.md](CHANGELOG.md).

## Für wen

Drei Mitarbeiterrollen arbeiten in der Verwaltung:

- **Administrator** darf alles, einschließlich Benutzer, Vorlagen, Briefpapier, Versand und den übrigen Einstellungen unter Administration.
- **Heilpraktiker** hat die fachlichen Rechte, stellt Rechnungen aus, versendet Zahlungserinnerungen und öffnet unter Administration nur Datenschutz.
- **Assistent** arbeitet an Patienten, Sitzungen, Terminen, Anamnesen, Therapieplänen, Dokumenten und Rezepten. Rechnungen, Einwilligungen, das Audit und die Statistiken sind sichtbar. Rechnungen stellt der Assistent nicht aus.

Patientinnen und Patienten melden sich getrennt davon im Portal an. Es gibt keine Online-Terminbuchung.

## Oberfläche

Die Screenshots stammen aus einer lokalen Instanz mit frei erfundenen Daten, Standardname, Standardfarben und ohne Praxislogo. E-Mail-Adressen enden auf `example.com`. Bankdaten sind nicht hinterlegt.

![Übersicht mit heutigen Terminen, offenen Punkten und Kennzahlen](docs/screenshots/uebersicht.png)

![Wochenkalender der Termine](docs/screenshots/wochenkalender.png)

![Patientenakte mit Übersicht](docs/screenshots/patientenakte.png)

![Ausgestellte Rechnung](docs/screenshots/rechnung.png)

![Patientenportal mit Terminen und Rechnungen](docs/screenshots/portal.png)

## Funktionsbereiche

Die Menünamen entsprechen der Navigation der Mitarbeiterverwaltung.

### Übersicht

Die Startseite **Übersicht** zeigt „Heute in der Praxis“: die Termine des Tages, offene Punkte und Schnellaktionen. Darunter stehen Kennzahlen und Grafiken zu Umsatz, Auslastung und häufigen Behandlungen. Der Filter ist das Kalenderjahr. Stornierte Rechnungen und Stornorechnungen zählen nicht zum Umsatz und nicht zu den offenen Rechnungen.

### Patienten

Unter **Patienten** liegen Stammdaten, Suche, Filter und die Akte. Die Akte teilt sich in die Tabs Übersicht, Termine, Sitzungen, Rechnungen, Anamnesen, Therapiepläne, Rezepte, Dokumente, Einwilligungen und Patientenportal sowie Änderungen und Aktenzugriff.

Ein Patient lässt sich deaktivieren. Hartes Löschen aus der Akte gibt es nicht; die endgültige Löschung folgt dem Löschkonzept unter Datenschutz.

### Sitzungen, Anamnese und Therapiepläne

**Sitzungen** sind die Behandlungsnotizen. Der Inhalt wird im Editor geschrieben und als Markdown angezeigt. Eine Sitzung ist nicht abgerechnet oder abgerechnet. Mehrere Sitzungen eines Patienten lassen sich pauschal oder nach Zeit auf eine Rechnung übernehmen. Die Übersicht der Sitzungen filtert nach Zeitraum, Patient und Status.

**Anamnese-Vorlagen** pflegt der Administrator mit frei definierbaren Feldern. Mitarbeiter füllen einen Bogen in der Praxis aus oder weisen ihn dem Patienten zu. Der Patient füllt ihn im Portal aus; jede Änderung wird sofort gespeichert, jede Bestätigung legt eine Version an.

**Therapiepläne** gehören zu einem Patienten. Titel, Datum und Inhalt stehen in der Akte. Das Portal zeigt sie in dieser Fassung nicht.

### Termine

**Termine** erscheinen als Woche, Tag oder Liste. Beim Anlegen und Ändern zeigt eine Wochenansicht belegte Zeiten und Überschneidungen. Ein Termin lässt sich absagen.

Unter **Kalender (CalDAV)** bindet die Administration einen Kalender an. Der Abgleich schreibt bestätigte Termine und liest fremde Einträge nur zur Anzeige. Verschiebt oder löscht jemand einen Termin im externen Kalender, entsteht ein Eintrag unter **Kalenderkonflikte**. Die Praxis übernimmt, lehnt ab, passt die Zeit an oder nimmt die Löschung zur Kenntnis.

Bestätigte Termine erhalten eine E-Mail-Erinnerung zum eingestellten Kalendertag. Standardlänge, Erinnerungszeitraum, Kalenderzeiten je Wochentag und die Wochenkapazität stehen unter **Termineinstellungen**.

### Dokumente, Rezepte und Vorlagen

In der Akte entstehen Dokumente aus einer Vorlage oder per Upload. Rezepte entstehen aus einer Rezeptvorlage oder ohne Vorlage. PDF, Text und Markdown lassen sich im Browser anzeigen. Die Freigabe fürs Portal speichert sofort.

Unter **Vorlagen** pflegt der Administrator Brief, Attest, Einverständnis und Rezept sowie die Texte der ausgehenden E-Mails. Platzhalter setzt ein Menü im Editor ein. Vor dem Erzeugen eines Dokuments oder Rezepts zeigt **Vorschau** die PDF, ohne zu speichern.

**Briefpapier** gilt je Dokumentart: Rechnung, Brief, Attest, Einverständnis und Rezept. Einstellbar sind Format, Maße, Abstände und Bausteine wie Adressfeld oder Patientenblock. Die Schriften liegen auf einer eigenen Seite und gelten für alle diese Dokumente.

### Rechnungen

Administrator und Heilpraktiker erstellen eine Rechnung unter **Rechnungen**. Positionen kommen von Hand oder aus nicht abgerechneten Sitzungen. Heilbehandlungen sind umsatzsteuerfrei; einzelne Positionen können MwSt. tragen, sofern das unter **Rechnungseinstellungen** erlaubt ist. Dort liegen auch Zahlungsziel, Nummernkreis, Standardpreise und der Schalter für Kleinunternehmer.

**Vorschau** zeigt die PDF mit dem Schriftzug „VORSCHAU“, ohne Nummer zu vergeben. Die Ausstellung erzeugt PDF und YAML. Optional hängt ZUGFeRD an der PDF. Liegt eine Bankverbindung vor, enthält die PDF einen GiroCode. Der Patient lädt die PDF über einen Link mit Code aus der E-Mail oder im Portal.

Eine Rechnung lässt sich als bezahlt markieren und manuell erinnern. **Stornieren** erzeugt eine Stornorechnung mit eigener Nummer. Übernommene Sitzungen werden wieder abrechenbar. An stornierte Rechnungen und an Stornorechnungen gehen keine Zahlungserinnerungen.

Das Layout der Rechnung einschließlich Briefbogen steht unter **Briefpapier**, Art Rechnung.

### Patientenportal

Das Portal ist von den Mitarbeiterkonten getrennt und auf schmalen Displays bedienbar. Die Anmeldung erfolgt mit einem Einmalcode per E-Mail, nach einer Einladung aus der Akte. Sichtbar sind eigene Termine, Rechnungen, freigegebene Dokumente und zugewiesene Anamnesen. Sitzungsnotizen und Therapiepläne erscheinen dort nicht.

### Datenschutz

Jeder Mitarbeiter sieht unter **Datenschutz** das Protokoll und die Auftragsverarbeitung. Einwilligungen erfasst die Praxis in der Akte. Administrator und Heilpraktiker merken eine Löschung vor und starten den Löschlauf nach der Aufbewahrungsfrist. Zugriffe auf die Akte stehen im Tab Änderungen und Aktenzugriff.

### Administration und Profil

Nur der Administrator öffnet die übrigen Seiten unter Administration:

- **Erscheinungsbild**: Anwendungsname, Logo, App-Icon und Farben
- **Praxisdaten**: Name, Anschrift und Kontakt der Praxis
- **Briefpapier** und **Schriften**
- **Vorlagen** und **Anamnese-Vorlagen**
- **Rechnungseinstellungen** und **Termineinstellungen**
- **Benutzer**
- **SMTP-Versand**
- **Kalender (CalDAV)**
- **Versand-Debugmodus**: ausgehende Mails liegen dann unter `/_debug/` und gelten als versendet

Im **Profil** ändert jeder Mitarbeiter das eigene Passwort und richtet die Anmeldung mit einem zweiten Faktor ein, per Authenticator-App oder E-Mail.

Nicht enthalten sind ein GebüH-Katalog, eine Lagerverwaltung, die Anbindung an Kassen und ein automatischer Bankabgleich.

## Installation

Voraussetzung sind Docker Engine und Docker Compose v2. Der Start:

```bash
docker compose up -d
```

Die Dienste stehen in [docker-compose.yml](docker-compose.yml). Eigene Passwörter und optional Image und Port gehören in eine nicht eingecheckte `.env` nach dem Muster von [.env.example](.env.example). Voraussetzungen, erster Login, Seed und die Images `nightly` und `stable` stehen in [docs/installation.md](docs/installation.md).

Die Oberfläche liegt danach auf `http://127.0.0.1:3000`, sofern `HP_PORT` unverändert bleibt.

## Weitere Unterlagen

- [docs/installation.md](docs/installation.md): Voraussetzungen, Start, erster Login und Seed, Images, `PUID`/`PGID`
- [docs/entwicklung.md](docs/entwicklung.md): lokale Entwicklung, Tests, Build, Dependabot
- [docs/betrieb.md](docs/betrieb.md): Sicherung, Wiederherstellung, Registry, Actions, `nightly`, `stable` und GitHub Release
- [SPEC.md](SPEC.md): fachliche Regeln
- [CHANGELOG.md](CHANGELOG.md): Anwendungsversionen
- [AGENTS.md](AGENTS.md): Kontext für die Weiterentwicklung

## Lizenz

© 2026 Christian Frey. Die Anwendung steht unter der GNU Affero General Public License, Version 3 (AGPL-3.0-only). Den vollständigen Text enthält [LICENSE](LICENSE).
