# SPEC: Heilpraktiker Praxisverwaltung

SPEC Version: 0.6 (Stand: 15. Dezember 2026)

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

Die Detailseite zeigt die Stammdaten, den Aktiv-Schalter, die Sitzungen und Kennzahlen: offene Rechnungen, letzte Sitzung, nächster Termin. Offene Rechnungen bleiben leer, solange Rechnungen fehlen. Die letzte Sitzung ist das Datum der neuesten Sitzungsnotiz und bleibt leer, solange keine Sitzung existiert. Der nächste Termin ist der früheste Beginn ab jetzt. Bei einem extern geänderten Termin zählt die vorgeschlagene Zeit, sonst der bestätigte Beginn. Extern gelöschte Termine zählen nicht. Die Kennzahl bleibt leer, wenn kein solcher Termin existiert.

Jede Änderung schreibt ein AuditEvent mit dem Anzeigenamen der Sitzung als Akteur und dem Zeitpunkt. Der Verlauf steht auf der Detailseite.

Auswahlfelder für neue Termine und neue Rechnungen lesen `GET /api/patients/options` und erhalten nur aktive Patienten.

Jeder Patient kann einen Portal-Zugang haben (eigener Login, getrennt von Staff-Accounts). Anamnese, Sitzungsnotizen und der Portal-Zugang sind nicht Teil der Stammdaten.

### 3.2 Behandlungsdokumentation

Die Behandlungsdokumentation umfasst die Sitzungsnotiz, den Anamnese-Bogen und den Therapieplan. Die Übernahme in eine Rechnung folgt mit der Rechnungsstellung.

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

#### Anamnese-Bögen

Ein Anamnese-Bogen ist eine Vorlage mit frei definierbaren Feldern. Die Administration pflegt die Vorlagen. Jeder angemeldete Mitarbeiter füllt sie bei einem Patienten aus.

Vorlage:

- Name, 1 bis 200 Zeichen, eindeutig ohne Groß- und Kleinschreibung.
- Aktiv oder inaktiv. Eine neue Vorlage ist aktiv. Der Schieberegler speichert sofort.
- Mindestens ein Feld, höchstens 40. Die Reihenfolge ist die Reihenfolge im Bogen.

Ein Feld hat eine Beschriftung von 1 bis 200 Zeichen. Innerhalb der Vorlage ist die Beschriftung eindeutig, ohne Groß- und Kleinschreibung. Der Feldtyp ist Text, Auswahl, Datum oder Mehrfachauswahl. Ein Feld kann Pflicht sein.

- Text: bis 10 000 Zeichen. Eine leere optionale Antwort bleibt leer.
- Auswahl: zwei bis 20 Möglichkeiten, je 1 bis 200 Zeichen, eindeutig innerhalb des Feldes ohne Groß- und Kleinschreibung. Die Antwort ist genau eine Möglichkeit. Eine optionale Antwort darf leer bleiben.
- Datum: Kalendertag vom 1. Januar 1900 bis zum 31. Dezember 2100. Eine optionale Antwort darf leer bleiben.
- Mehrfachauswahl: dieselben Regeln für die Möglichkeiten. Die Antwort ist eine Teilmenge ohne Doppelte, in der Reihenfolge der Vorlage.

Bei Text und Datum speichert die Vorlage keine Möglichkeiten. Hartes Löschen einer Vorlage gibt es nicht. Deaktivieren nimmt sie aus der Auswahl für neue Anamnesen. Bestehende Anamnesen bleiben.

Eine ausgefüllte Anamnese gehört zu genau einem Patienten und zu genau einer Vorlage. Dieselbe Vorlage darf bei einem Patienten mehrfach verwendet werden. Deaktivieren des Patienten lässt die Anamnesen bestehen. Neue Anamnesen sind weiter möglich.

Beim Ausfüllen speichert die Anwendung den Namen und die Felder der Vorlage. Eine spätere Änderung der Vorlage ändert bestehende Anamnesen nicht. Die Vorlage einer bestehenden Anamnese lässt sich nicht wechseln. Eine inaktive Vorlage lässt sich für eine neue Anamnese nicht wählen, auch nicht über die Schnittstelle. Eine bestehende Anamnese bleibt änderbar.

Pflicht beim Ausfüllen und beim Ändern:

- Datum: Kalendertag der Erhebung, nicht vor dem 1. Januar 1900 und nicht nach dem heutigen Tag in Europe/Berlin.
- Jede Pflichtantwort. Optionale Antworten dürfen leer sein.

Die Patientenseite zeigt alle Anamnesen dieses Patienten, neueste zuerst: Datum absteigend, am selben Tag die höhere Id zuerst. Die Zeile zeigt Datum, Vorlagenname und einen Auszug der ersten gefüllten Textantwort.

Anlegen und Ändern einer Vorlage, der Aktiv-Schalter, Anlegen und Ändern einer ausgefüllten Anamnese, die Zuweisung an einen Patienten und „Anamnese beendet“ schreiben ein AuditEvent mit Akteur, Zeitpunkt und dem Stand davor und danach. Eine unveränderte Speicherung schreibt keins. Das sofortige Speichern einzelner Antworten im Portal schreibt keins. Jeder angemeldete Mitarbeiter darf Anamnesen anlegen, ändern und zuweisen. Vorlagen pflegt nur die Rolle Administrator.

**Zuweisung an den Patienten**

Ein angemeldeter Mitarbeiter weist eine aktive Vorlage einem Patienten zu. Dabei entsteht eine Anamnese mit leeren Antworten. Name und Felder werden festgehalten. Das Datum ist der Tag der Zuweisung in Europe/Berlin. Dieselbe Vorlage darf mehrfach zugewiesen werden. Eine inaktive Vorlage ist nicht zuweisbar. Deaktivieren des Patienten lässt die Zuweisung bestehen.

Die E-Mail des Patienten muss gültig sein. Fehlt sie oder ist sie ungültig, wird die Zuweisung abgelehnt. Es entsteht keine Anamnese und es geht keine Mail hinaus.

Ist die Adresse gültig, geht eine E-Mail mit einem persönlichen Link zur Portal-Anmeldung hinaus. Der Link gilt sieben Tage und nur einmal. Er meldet genau diesen Patienten an. Die Sitzung ist von der Mitarbeiter-Sitzung getrennt und folgt der konfigurierten Gültigkeit. Steht in der Konfiguration eine öffentliche Adresse, verwendet der Link diese, sonst die Adresse des Aufrufs.

Schlägt der Versand fehl, wird die Zuweisung nicht gespeichert. Ist der Versand-Debugmodus an, schreibt die Anwendung die Mail nach `/_debug/` und behandelt sie als zugestellt.

**Ausfüllen im Portal**

Das Portal zeigt diesem Patienten nur die ihm zugewiesenen Anamnesen. Die Seite ist auf schmalen Displays in einer Spalte bedienbar. Felder, Auswahl und die Schaltfläche bleiben ohne seitliches Verschieben erreichbar.

Jede Änderung einer Antwort wird sofort gespeichert. Während des Ausfüllens gibt es keinen Speichern-Button. Pflichtfelder dürfen leer bleiben, bis der Patient den Bogen abschließt. Ein gesetzter Wert muss zum Feldtyp passen. Das sofortige Speichern legt keine Version an.

Die Schaltfläche „Anamnese beendet“ übernimmt den aktuellen Stand als neue Version mit Zeitstempel und kehrt zur Auswahl zurück. Die Antworten bleiben auf dem Bogen. Der Patient kann ihn danach weiter ändern. Jedes weitere Bestätigen legt eine weitere Version an, auch wenn die Antworten gleich geblieben sind. Akteur des AuditEvents ist der Name des Patienten.

Mitarbeiter sehen an der Anamnese die Versionen mit Zeitstempel. Zwei Versionen lassen sich gegenüberstellen. Geänderte Antworten sind hervorgehoben. Vor der zweiten Version gibt es keinen Vergleich. Der aktuelle Stand kann von der letzten Version abweichen, solange der Patient nach einem Abschluss weiter geschrieben und noch nicht erneut beendet hat. Eine vom Mitarbeiter selbst ausgefüllte Anamnese hat keine solchen Versionen.

#### Therapiepläne

Ein Therapieplan gehört zu genau einem Patienten. Deaktivieren des Patienten lässt die Pläne bestehen. Neue Pläne sind weiter möglich. Der Patient lässt sich danach nicht wechseln.

Pflichtfelder:

- Titel, 1 bis 200 Zeichen.
- Datum: Kalendertag, nicht vor dem 1. Januar 1900 und nicht nach dem heutigen Tag in Europe/Berlin.
- Inhalt: Freitext, mindestens ein Zeichen, höchstens 20 000 Zeichen.

Die Ansicht rendert den Inhalt als Markdown wie bei der Sitzungsnotiz. HTML wird nicht ausgeführt. Bilder werden nicht geladen.

Die Patientenseite zeigt alle Therapiepläne dieses Patienten, neueste zuerst: Datum absteigend, am selben Tag die höhere Id zuerst.

Anlegen und Ändern schreiben ein AuditEvent mit Akteur, Zeitpunkt und dem Stand davor und danach. Eine unveränderte Speicherung schreibt keins. Jeder angemeldete Mitarbeiter darf Therapiepläne anlegen und ändern. Das Patientenportal zeigt sie in dieser Fassung nicht. Hartes Löschen gibt es in dieser Fassung nicht.

### 3.3 Termine & CalDAV

Termine werden in der Anwendung verwaltet und per CalDAV mit einem Kalender synchronisiert. Diese Fassung versendet noch keine E-Mails. Erinnerungen per E-Mail (konfigurierbare Vorlaufzeit) bleiben vorgesehen und werden später nur für bestätigte, nicht gelöschte Termine versendet. Solange ein Termin extern gelöscht ist, entsteht keine Erinnerungsaufgabe.

Ein Termin gehört zu genau einem Patienten. Neue Termine und ein Wechsel des Patienten sind nur mit einem aktiven Patienten möglich. Ein bereits zugeordneter inaktiver Patient darf bleiben.

Pflichtfelder:

- Patient
- Titel, 1 bis 200 Zeichen
- Beginn und Ende als Zeitpunkt. Das Ende liegt nach dem Beginn. Die Dauer beträgt höchstens 24 Stunden. Die Oberfläche spricht Europe/Berlin. Die API nimmt eine Berliner Uhrzeit `JJJJ-MM-TTTHH:MM` oder einen ISO-Zeitpunkt mit Offset entgegen und antwortet in UTC.

Optional: Ort bis 200 Zeichen, Notiz bis 4 000 Zeichen. Eine neue Anlage ist bestätigt.

Status:

- `confirmed` (bestätigt)
- `externally_changed` (extern geändert). Beginn und Ende bleiben die letzte bestätigte Zeit. Die externe Zeit liegt als Vorschlag daneben.
- `externally_deleted` (extern gelöscht)

Die Übersicht zeigt Termine ab heute in Europe/Berlin, 30 Zeilen, Beginn aufsteigend. Filter sind Zeitraum, Patient und Status. Die Patientenseite zeigt die kommenden Termine dieses Patienten.

Jeder angemeldete Mitarbeiter darf Termine anlegen, ändern und externe Änderungen entscheiden. Anlegen, Ändern, die Entscheidung und der erkannte externe Wechsel schreiben ein AuditEvent. Der Abgleich selbst ist der Akteur „CalDAV-Abgleich“.

**CalDAV-Zugang**

Die Administration speichert genau einen Kalender: URL der Kalendersammlung, Benutzer und Passwort. Das Passwort wird mit dem Schlüssel aus der Konfiguration verschlüsselt. Die Oberfläche und die Leseschnittstelle zeigen es nicht, nur ob eines gespeichert ist. Ein leeres Passwort beim Speichern lässt das bisherige unverändert. Ein Verbindungstest prüft die Sammlung und gibt keinen Geheimtext zurück.

**Synchronisation**

Jeder Termin hat eine stabile UID. Der Abgleich schreibt und liest genau diese UID, dadurch entsteht kein zweiter Termin. Ein bestätigter Termin, der lokal neuer ist als der letzte erfolgreiche Versand, wird per PUT geschrieben. Ist der Kalender nicht eingerichtet, bleibt der Termin lokal und wird nachgereicht.

Ein periodischer Job prüft den Kalender alle 15 Minuten in Europe/Berlin. Der Job ist aus, bis ein Administrator den Schieberegler einschaltet. „Jetzt ausführen“ startet denselben Abgleich auch bei ausgeschaltetem Zeitplan. Jeder Lauf schreibt ein Protokoll mit Erfolg, Warnungen oder Fehler.

Erkennung, sobald der Termin schon einmal im Kalender stand:

- Verschiebung: etag, sonst SEQUENCE oder Last-Modified, weicht ab und Beginn oder Ende unterscheiden sich von der letzten bestätigten Zeit. Der Status wird `externally_changed`, der Vorschlag wird gespeichert, eine offene Aufgabe der Art `moved` entsteht.
- Löschung: der Eintrag fehlt. Der Status wird `externally_deleted`, eine offene Aufgabe der Art `deleted` entsteht. Es entsteht keine Aufgabe für eine Erinnerung.
- Weicht nur etag, SEQUENCE oder Last-Modified ab, die Zeit aber nicht, wird die Revision gespeichert und keine Aufgabe angelegt.

Eine zweite Ausführung legt weder einen weiteren Termin noch eine zweite offene Aufgabe an. Liegt schon eine offene Aufgabe, wird sie bei einer erneuten Verschiebung aktualisiert. Ein extern gelöschter Termin wird nicht erneut in den Kalender geschrieben.

**Entscheidung**

Solange der Status nicht bestätigt ist, gilt der Termin nicht als bestätigt.

- Übernehmen: die vorgeschlagene Zeit wird die bestätigte Zeit. Der Kalender behält den verschobenen Eintrag.
- Ablehnen: die bisherige Zeit bleibt, der Kalender wird auf diese Zeit zurückgeschrieben, der Status wird bestätigt.
- Manuell anpassen: die eingegebene Zeit wird gespeichert, in den Kalender geschrieben und der Status wird bestätigt.
- Reaktivieren: nur nach externer Löschung. Der Termin wird wieder bestätigt und in den Kalender geschrieben.
- Zur Kenntnis nehmen: nur nach externer Löschung. Die Aufgabe schließt, der Termin bleibt gelöscht und wird nicht in den Kalender geschrieben.

Schlägt das Zurückschreiben fehl, bleibt der bisherige Status bestehen.

### 3.4 Rechnungen

Wiederverwendung der OIM-Ausstellungsstrecke (PDF, YAML, Mail, Debug-Modus, GiroCode, ZUGFeRD schaltbar).

Neu:

- Positionen können aus Sitzungsnotizen übernommen werden (Text, Dauer/Menge, optional Preis).
- Anzeige, welche Sitzungen noch nicht abgerechnet wurden.
- Manuelle Zahlungserinnerungen mit Status (gesendet, offen, erledigt).
- Patientenportal-Download (ähnlich dem sicheren Download-Link aus OIM, mit Code per Mail).
- Kleingewerbe kann Rechnungen ohne MwSt. ausstellen, dies ist in den Administrationseinstellungen zu hinterlegen. Heilpraktikerrechnungen sind für therapeutische Heilbehandlungen gemäß § 4 Nr. 14 Buchst. a UStG umsatzsteuerfrei – es darf keine Mehrwertsteuer ausgewiesen werden. Entscheidend ist der therapeutische Zweck, nicht allein die Berufsbezeichnung. ⁠ Wellness-Angebote, Coaching oder Warenverkauf ohne konkreten Heilzweck unterliegen dagegen der regulären 19 % USt und müssen separat ausgewiesen werden. Daher muss es trotzdem möglich sein, für einzelne Positionen die MwSt zu aktivieren, jedoch ist sie standardmäßig nicht aktiv.

### 3.5 Patientenportal

Eigener Login-Bereich für Patienten, getrennt von den Mitarbeiterkonten:

- Termine einsehen (nur eigene)
- Rechnungen herunterladen
- Dokumente einsehen/herunterladen
- Voll responsive / mobile-fähig

In dieser Fassung meldet sich der Patient über den einmaligen Link aus der Zuweisungsmail an und füllt die zugewiesenen Anamnese-Bögen aus. Termine, Rechnungen und Dokumente zeigt das Portal noch nicht. Stammdaten bleiben nur für Mitarbeiter schreibbar. Einwilligungen folgen mit den übrigen DSGVO-Funktionen.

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
4. Statistik-Dashboard: Schöne Auswertung mit ansprechenden Grafiken, wo es sinnvoll ist
5. Portal: allgemeiner Passwort-Reset. Der einmalige Anmeldelink einer Anamnese-Zuweisung steht in Abschnitt 3.2.

---

*Diese SPEC ist ein Arbeitsstand. Sie wird schrittweise verfeinert und mit Versionen versehen. Fachregeln werden nicht still abweichend implementiert.*

## Changelog der Spec

### 0.6 – 15. Dezember 2026

- Eine aktive Anamnese-Vorlage kann einem Patienten zugewiesen werden. Ohne gültige E-Mail gibt es keine Zuweisung und keine Mail.
- Die Mail enthält einen einmaligen Link zur Portal-Anmeldung, sieben Tage gültig. Die Sitzung ist von der Mitarbeiter-Sitzung getrennt.
- Schlägt der Versand fehl, bleibt die Zuweisung aus. Der Versand-Debugmodus schreibt die Mail nach `/_debug/`.
- Im Portal füllt der Patient den Bogen aus. Jede Antwort wird sofort gespeichert, ohne Speichern-Button und ohne Version.
- „Anamnese beendet“ legt eine Version mit Zeitstempel an und kehrt zur Auswahl zurück. Die Antworten bleiben. Jedes weitere Beenden legt eine weitere Version an.
- Mitarbeiter sehen die Versionen und hervorgehobene Änderungen zwischen zwei Versionen.

### 0.5 – 15. Dezember 2026

- Anamnese-Vorlagen unter Administration: Name, Aktiv-Schalter, Felder vom Typ Text, Auswahl, Datum oder Mehrfachauswahl.
- Deaktivieren nimmt die Vorlage aus der Auswahl für neue Anamnesen. Eine ausgefüllte Anamnese behält Name und Felder der Vorlage.
- Mehrere Anamnesen je Patient, auf der Detailseite neueste zuerst. Anlegen und Ändern schreiben ein AuditEvent.
- Therapiepläne mit Titel, Datum und Markdown-Inhalt, einem Patienten zugeordnet, auf der Detailseite sichtbar. Anlegen und Ändern schreiben ein AuditEvent.

### 0.4 – 15. Dezember 2026

- Termine mit Patient, Titel, Beginn und Ende, Ort und Notiz. Status bestätigt, extern geändert oder extern gelöscht.
- CalDAV-Zugang in der Administration, Passwort verschlüsselt, Verbindungstest ohne Klartext.
- Abgleich über die UID. Externe Verschiebung oder Löschung wird über etag, sonst SEQUENCE oder Last-Modified erkannt und erzeugt genau eine offene Aufgabe.
- Übernehmen, ablehnen, manuell anpassen, reaktivieren oder zur Kenntnis nehmen. Erst danach ist der Termin wieder bestätigt. Ein extern gelöschter Termin erzeugt keine Erinnerungsaufgabe.
- Der Job läuft alle 15 Minuten, lässt sich abschalten und manuell starten. Jeder Lauf schreibt ein Protokoll. Ein zweiter Lauf erzeugt keine Duplikate.
- Der nächste Termin auf der Patientenseite ist der früheste relevante Beginn ab jetzt. E-Mail-Erinnerungen bleiben aus.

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
