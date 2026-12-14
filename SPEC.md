# SPEC: Heilpraktiker Praxisverwaltung

SPEC Version: 0.3 (Stand: 14. Dezember 2026)

Diese SPEC beschreibt das Soll der neuen Anwendung. Es handelt sich um ein Greenfield-Projekt. Es gibt keine Altdaten und keine Migration. Die Anwendung startet mit leerer Datenbank und dem Seed.

Technische Leitplanke: Die Anwendung läuft in einem Docker-Container. Der Stack bleibt der von OIM (NestJS + React/Vite + TypeScript + Prisma/MariaDB + pnpm-Monorepo). Rechnungen, Dokumente und Vorlagen liegen auf Volumes. Datenbankzugänge, Verschlüsselungsschlüssel und Session-Geheimnis stehen in `/config/config.yaml`. SMTP liegt verschlüsselt in der Datenbank. Benutzerkonten liegen in der Datenbank.

Wiederverwendung aus OIM ist erwünscht und wird in den jeweiligen Abschnitten markiert.

---

## 1. Überblick / Ziele

Die Anwendung unterstützt Heilpraktiker (und ihre Assistenten) bei der Verwaltung von Patienten, Terminen, Behandlungen, Rechnungen, Rezepten und Dokumenten. Patienten erhalten ein Portal zum Einsehen von Terminen, Rechnungen und Dokumenten.

Kernziele:

- Patientenverwaltung mit Anamnese, Sitzungsnotizen, Verlauf und Therapieplänen
- Termine mit CalDAV-Anbindung und E-Mail-Erinnerungen
- Rechnungen, die Positionen und Zeiten aus Sitzungsnotizen übernehmen können
- Rezeptverwaltung und Vorlagen-System (Briefe, Atteste, Einverständnisse, Rezeptvorlagen)
- Vertrags- und Dokumentenverwaltung
- Patientenportal (Login, Termine, Rechnungen, Dokumente) – voll responsive
- Mehrbenutzer mit Rollen
- Statistiken und Reports
- DSGVO-Features (Einwilligungen, Löschkonzepte, Audit-Logs)
- Manuelle Zahlungserinnerungen mit Status-Tracking
- Debug-Modus für Rechnungen, Mails und Patientenlogins

Nicht im Scope (vorerst):

- GebüH-spezifische Positionsautomatik
- Heilmittel-/Lagerverwaltung
- Anbindung an Versicherungen oder Kassen
- Online-Terminbuchung durch Patienten

---

## 2. Scope

### 2.1 Im Scope

| Bereich | Soll |
| --- | --- |
| Patienten | CRUD, Anamnese, Sitzungen, Verlauf, Therapiepläne, Portal-Zugang |
| Termine | CRUD, CalDAV-Sync, Erinnerungen, Konfliktbehandlung bei externen Änderungen |
| Rechnungen | Erstellung mit Übernahme aus Sitzungen, Versand, Download, manuelle Zahlungserinnerungen |
| Rezepte | Erstellung, Vorlagen, Versand/Download |
| Dokumente & Verträge | Verwaltung, Vorlagen, Zuordnung zu Patienten |
| Vorlagen-System | Briefe, Atteste, Einverständnisse, Rezeptvorlagen, Rechnungspositionen |
| Benutzer & Rollen | Heilpraktiker, Assistenten/Mitbehandler, Administration |
| Patientenportal | Login, Termine einsehen, Rechnungen/Dokumente herunterladen |
| Statistiken | Umsatz, Auslastung, häufige Behandlungen, offene Rechnungen |
| DSGVO | Einwilligungen, Löschkonzepte, Audit-Logs |
| Administration | Einstellungen, Firmen/Praxisdaten, Debug-Modus, Vorlagen |

### 2.2 Out of Scope (vorerst)

- GebüH-Katalog und automatische Positionsberechnung
- Lager/Heilmittelverwaltung
- Online-Buchung durch Patienten
- Automatischer Bankabgleich
- Mehrere Praxen / Mandantenfähigkeit (eine Praxis reicht)

---

## 3. Funktionale Anforderungen (Auszug – vollständige Version folgt schrittweise)

### 3.1 Patienten

Ein Patient ist der zentrale Stammdatensatz. Hartes Löschen gibt es nicht. Deaktivieren setzt `active` auf falsch, aktivieren setzt es zurück. Der Aktiv-Schalter ist ein Schieberegler und speichert sofort.

Pflichtfelder:

- Name
- Anschrift aus Straße, Hausnummer, PLZ und Ort
- E-Mail (für Portal und Rechnungen)
- Geburtsdatum, kein Datum in der Zukunft
- Geschlecht: weiblich, männlich, divers oder keine Angabe

Optional: Telefon, Anrede, Notizen. Einwilligungen folgen mit den übrigen DSGVO-Funktionen.

Die Liste filtert standardmäßig auf aktive Patienten. Die Suche trifft einen Teil des Namens oder der E-Mail, ohne Groß- und Kleinschreibung. Eine Seite enthält 30 Zeilen.

Die Detailseite zeigt die Stammdaten, den Aktiv-Schalter, die Sitzungen und Kennzahlen: offene Rechnungen, letzte Sitzung, nächster Termin. Offene Rechnungen und der nächste Termin bleiben leer, solange Rechnungen und Termine fehlen. Die letzte Sitzung ist das Datum der neuesten Sitzungsnotiz und bleibt leer, solange keine Sitzung existiert.

Jede Änderung schreibt ein AuditEvent mit dem Anzeigenamen der Sitzung als Akteur und dem Zeitpunkt. Der Verlauf steht auf der Detailseite.

Auswahlfelder für neue Termine und neue Rechnungen lesen `GET /api/patients/options` und erhalten nur aktive Patienten.

Jeder Patient kann einen Portal-Zugang haben (eigener Login, getrennt von Staff-Accounts). Anamnese, Sitzungsnotizen und der Portal-Zugang sind nicht Teil der Stammdaten.

### 3.2 Behandlungsdokumentation

Anamnese-Bögen, Verlauf und Therapiepläne folgen später. Diese Fassung umfasst die Sitzungsnotiz. Die Übernahme in eine Rechnung folgt mit der Rechnungsstellung.

Eine Sitzungsnotiz gehört zu genau einem Patienten. Deaktivieren des Patienten lässt die Sitzungen bestehen. Die Übersicht findet sie weiter.

Pflichtfelder:

- Datum: Kalendertag der Sitzung, nicht vor dem 1. Januar 1900 und nicht nach dem heutigen Tag in Europe/Berlin.
- Zeit: entweder die Dauer in ganzen Minuten von 1 bis 1440 oder Start- und Endzeit am selben Tag. Start und Ende sind Uhrzeiten `HH:MM`, das Ende liegt nach dem Start. Beides zugleich ist ungültig. Fehlt beides, ist die Sitzung ungültig. Bei einer Uhrzeit speichert die Anwendung die Differenz als Dauer in Minuten. Ohne Uhrzeit bleiben Start und Ende leer.
- Inhalt: Freitext, mindestens ein Zeichen, höchstens 20 000 Zeichen.

Abrechnung:

- Status `unbilled` (nicht abgerechnet) oder `billed` (abgerechnet). Eine neue Sitzung ist nicht abgerechnet, solange der Status nicht ausdrücklich gesetzt wird.
- Der Status kann auf abgerechnet oder zurück auf nicht abgerechnet gesetzt werden. Die spätere Rechnungsstellung setzt ihn auf abgerechnet.

Listen:

- Die Patientendetailseite zeigt die Sitzungen dieses Patienten, neueste zuerst: Datum absteigend, am selben Tag die spätere Startzeit zuerst, Sitzungen ohne Uhrzeit danach, bei Gleichstand die höhere Id zuerst.
- Die Übersicht „Nicht abgerechnete Sitzungen“ zeigt Sitzungen aller Patienten. Voreingestellt ist der Status nicht abgerechnet. Filter sind der Zeitraum von/bis einschließlich, ein Patient und der Status (nicht abgerechnet, abgerechnet, alle). Eine Seite hat 30 Zeilen. Sortierung: Datum absteigend, dann Patientenname aufsteigend, dann Id absteigend.

Darstellung und Protokoll:

- Die Ansicht rendert den Inhalt als Markdown: Überschriften, Listen, fett, kursiv und Links. HTML im Inhalt wird nicht ausgeführt. Bilder werden nicht geladen.
- Anlegen, Ändern, der Statuswechsel und Löschen schreiben ein AuditEvent mit Akteur, Zeitpunkt und dem Stand davor und danach. Löschen entfernt die Sitzung. Das AuditEvent bleibt.
- Jeder angemeldete Mitarbeiter darf Sitzungen anlegen, ändern, als abgerechnet markieren und löschen. Das Patientenportal zeigt sie in dieser Fassung nicht.

### 3.3 Termine & CalDAV

Termine werden in der Anwendung verwaltet und per CalDAV mit externen Kalendern synchronisiert.

**Konfliktbehandlung bei externen Änderungen:**

- Ein Cron-Job (oder periodischer Sync) prüft den CalDAV-Kalender.
- Wird ein Termin extern verschoben oder gelöscht, wird dies erkannt (über UID + etag/sequence oder last-modified).
- Die Anwendung markiert den Termin als „extern geändert“ und zeigt dem Benutzer eine Aufgabe/Benachrichtigung.
- Der Benutzer entscheidet: Änderung übernehmen, ablehnen oder manuell anpassen.
- Erst nach Bestätigung werden Erinnerungen angepasst oder unterdrückt.
- Gelöschte externe Termine erzeugen keine Erinnerung mehr, solange sie nicht reaktiviert werden.

Erinnerungen per E-Mail (konfigurierbare Vorlaufzeit) werden nur für bestätigte, nicht gelöschte Termine versendet.

### 3.4 Rechnungen

Wiederverwendung der OIM-Ausstellungsstrecke (PDF, YAML, Mail, Debug-Modus, GiroCode, ZUGFeRD schaltbar).

Neu:

- Positionen können aus Sitzungsnotizen übernommen werden (Text, Dauer/Menge, optional Preis).
- Anzeige, welche Sitzungen noch nicht abgerechnet wurden.
- Manuelle Zahlungserinnerungen mit Status (gesendet, offen, erledigt).
- Patientenportal-Download (ähnlich dem sicheren Download-Link aus OIM, mit Code per Mail).
- Kleingewerbe kann Rechnungen ohne MwSt. ausstellen, dies ist in den Administrationseinstellungen zu hinterlegen. Heilpraktikerrechnungen sind für therapeutische Heilbehandlungen gemäß § 4 Nr. 14 Buchst. a UStG umsatzsteuerfrei – es darf keine Mehrwertsteuer ausgewiesen werden. Entscheidend ist der therapeutische Zweck, nicht allein die Berufsbezeichnung. ⁠ Wellness-Angebote, Coaching oder Warenverkauf ohne konkreten Heilzweck unterliegen dagegen der regulären 19 % USt und müssen separat ausgewiesen werden. Daher muss es trotzdem möglich sein, für einzelne Positionen die MwSt zu aktivieren, jedoch ist sie standardmäßig nicht aktiv.

### 3.5 Patientenportal

Eigener Login-Bereich für Patienten:

- Termine einsehen (nur eigene)
- Rechnungen herunterladen
- Dokumente einsehen/herunterladen
- Voll responsive / mobile-fähig

Kein Schreibzugriff auf Stammdaten oder Behandlungen durch Patienten (außer ggf. eigene Einwilligungen bestätigen).

### 3.6 Rollen

- Administrator (volle Rechte, wie in OIM)
- Heilpraktiker (volle fachliche Rechte)
- Assistent / Mitbehandler (eingeschränkte Rechte, z. B. keine Rechnungsausstellung oder keine Benutzerverwaltung)

### 3.7 DSGVO

- Einwilligungen (mit Zeitpunkt und Version)
- Audit-Logs für Zugriffe und Änderungen an Patientendaten
- Löschkonzept (Soft-Delete + endgültige Löschung nach Frist, mit Protokoll)
- Auftragsverarbeitung dokumentierbar

### 3.8 Debug-Modus

Wie in OIM: Versand-Debugmodus fängt Mails ab und schreibt nach `/_debug/`. Zusätzlich Test-Patienten und Test-Logins möglich.

---

## 4. Technischer Stack (übernommen aus OIM)

- Monorepo pnpm, NestJS (API), React + Vite + TypeScript (Frontend)
- MariaDB + Prisma
- Docker mit einem Volume für die Daten, als Unterverzeichnisse darin dann z.B.: `/config`, `/invoices`, `/documents`, `/data`, ...
- Session-Auth (HttpOnly-Cookie)
- Schieberegler für boolesche Werte mit sofortiger Speicherung
- Linke einklappbare Sidebar (Zustand im Browser gemerkt)
- AuditEvent für relevante Änderungen
- Serverseitige PDF-Erzeugung mit Briefbogen und Schriften

---

## 5. Offene Punkte / nächste Entscheidungen

1. Abbildung einer Sitzungsnotiz auf Rechnungspositionen (Preis, Menge, Mehrwertsteuer). Die Sitzung selbst steht in Abschnitt 3.2.
2. CalDAV-Client: Anbindung an bestehende (z. B. Nextcloud, Google, Apple, grommunio)? - Ja!
3. Erinnerungszeiten und Vorlagen für Terminerinnerungen. In den Admin-Einstellungen konfigurierbar.
4. Umfang der Anamnese-Bögen: frei konfigurierbare Vorlagen.
5. Statistik-Dashboard: Schöne Auswertung mit ansprechenden Grafiken, wo es sinnvoll ist
6. Portal: Passwort-Reset und Einladungsflow für Patienten.

---

*Diese SPEC ist ein Arbeitsstand. Sie wird schrittweise verfeinert und mit Versionen versehen. Fachregeln werden nicht still abweichend implementiert.*

## Changelog der Spec

### 0.3 – 14. Dezember 2026

- Sitzungsnotizen: ein Patient, Datum, Dauer oder Start und Ende, Markdown-Inhalt, Status nicht abgerechnet oder abgerechnet.
- Liste auf der Patientendetailseite, neueste zuerst. Die Kennzahl letzte Sitzung zeigt dieses Datum.
- Übersicht nicht abgerechneter Sitzungen mit Filter nach Zeitraum, Patient und Status.
- Anlegen, Ändern, Statuswechsel und Löschen schreiben ein AuditEvent. Anamnese, Therapiepläne und die Rechnungsübernahme bleiben offen.

### 0.2 – 14. Dezember 2026

- Die Anwendung heißt Praxisverwaltung. Die technische Kennung ist `hp`. Der Name onex entfällt.
- Patientenstammdaten: Pflicht- und optionale Felder, Deaktivieren ohne hartes Löschen, Liste mit „nur aktive“, Suche und 30 Zeilen, Detail mit Kennzahlen-Platzhaltern, AuditEvent je Änderung, Auswahl neuer Termine und Rechnungen nur aus aktiven Patienten.

### 0.1 – 14. Dezember 2026

- Ausgangsstand.
