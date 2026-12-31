# SPEC: Heilpraktiker Praxisverwaltung

SPEC Version: 0.47 (Stand: 31. Dezember 2026)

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
| Vorlagen-System | Briefe, Atteste, Einverständnisse, Rezeptvorlagen, E-Mail-Vorlagen, Rechnungspositionen |
| Benutzer & Rollen | Heilpraktiker, Assistenten/Mitbehandler, Administration |
| Patientenportal | Login, Termine einsehen, Rechnungen/Dokumente herunterladen |
| Statistiken | Umsatz, Auslastung, häufige Behandlungen, offene Rechnungen |
| DSGVO | Einwilligungen, Löschkonzepte, Audit-Logs |
| Administration | Einstellungen, Firmen/Praxisdaten, Logo, App-Icon, Anwendungsname, Farben, Termineinstellungen einschließlich Kalenderzeiten, Wochenkapazität, Briefpapier einschließlich Rechnungslayout, Nummernkreis, Schriften, Debug-Modus, Vorlagen, Datenschutz |

### 2.2 Out of Scope (vorerst)

- GebüH-Katalog und automatische Positionsberechnung
- Lager/Heilmittelverwaltung
- Online-Buchung durch Patienten
- Automatischer Bankabgleich
- Mehrere Praxen / Mandantenfähigkeit (eine Praxis reicht)

---

## 3. Funktionale Anforderungen (Auszug – vollständige Version folgt schrittweise)

### 3.1 Patienten

Ein Patient ist der zentrale Stammdatensatz. Hartes Löschen aus der Akte gibt es nicht. Die endgültige Löschung folgt Abschnitt 3.7. Deaktivieren setzt `active` auf falsch, aktivieren setzt es zurück. Der Aktiv-Schalter ist ein Schieberegler und speichert sofort. Solange eine Löschung vorgemerkt ist, sind Stammdaten und der Aktiv-Schalter gesperrt.

Pflichtfelder:

- Name
- Anschrift aus Straße, Hausnummer, PLZ und Ort
- E-Mail (für Portal und Rechnungen)
- Geburtsdatum, kein Datum in der Zukunft
- Geschlecht: weiblich, männlich, divers oder keine Angabe

Optional: Telefon, Anrede, Notizen. Einwilligungen stehen in Abschnitt 3.7.

Für die Anrede bietet das Formular „Keine Angabe“, „Frau“, „Herr“ und „Andere Anrede …“ mit freier Eingabe von höchstens 40 Zeichen an. Eine bereits gespeicherte Anrede, die keiner festen Auswahl entspricht, erscheint unverändert als freie Eingabe. Gespeichert wird weiterhin Text. In der Maske stehen Straße und Hausnummer in einer Zeile, darunter PLZ und Ort nebeneinander. Auf schmalen Displays stehen alle Felder gleich breit untereinander. E-Mail und Telefon stehen zusammen.

Die Liste filtert standardmäßig auf aktive Patienten. Die Suche trifft einen Teil des Namens oder der E-Mail, ohne Groß- und Kleinschreibung. Eine Seite enthält 30 Zeilen. Voreingestellt ist die Sortierung nach Name aufsteigend. Sortieren lässt sich auf- und absteigend nach Name, E-Mail, Ort und Geburtsdatum, bei Gleichstand nach Name und Id. Die Zählzeile lautet bei einem Treffer „1 Patient“. Für Adresse, Bedienung und den Aktiv-Schalter in der Liste gilt Abschnitt 3.16.

Die Detailseite zeigt Kopfzeile mit Name, Aktiv-Schalter und den Hinweis zur vorgemerkten Löschung. Darunter stehen Tabs in dieser Reihenfolge: Übersicht, Termine, Sitzungen, Rechnungen, Anamnesen, Therapiepläne, Rezepte, Dokumente, Einwilligungen und Patientenportal, Änderungen und Aktenzugriff. Die Tabs stehen in einer Leiste und brechen bei Platzmangel um, sodass kein Tab halb sichtbar ist. Der aktive Tab ist immer sichtbar. Der aktive Tab steht in der URL. Ohne Angabe öffnet sich die Übersicht. Der Tab Übersicht steht unter `?tab=uebersicht`. Bisherige Links mit `?tab=stammdaten` öffnen die Übersicht und werden auf `?tab=uebersicht` weitergeleitet. Die Tab-Leiste bricht bei Platzmangel um, sodass jeder Tab vollständig sichtbar bleibt. Der Anker `#sitzungen` öffnet den Tab Sitzungen. Jeder Tab mit einer Liste zeigt sie in einem Bereich mit Überschrift, dem Button zum Anlegen oben rechts und einer Tabelle mit der Spalte „Aktionen“. Detail- und Anlegeseiten eines Patienten zeigen in der Pfadnavigation „Patienten / <Patientenname>“. Der Name führt zurück in den Tab, aus dem die Seite geöffnet wurde, sonst in den passenden Tab: Sitzungen, Anamnesen, Therapiepläne, Dokumente, bei Rezepten Rezepte, Termine und Rechnungen. Das gilt auch für Termine und Rechnungen aus der Akte. Aus einer Gesamtliste geöffnete Termine und Rechnungen führen zurück zu dieser Liste. Im Tab Dokumente stehen zuerst die vorhandenen Dokumente, darunter die Erstellung aus einer Vorlage und darunter der Upload. Im Tab Rezepte stehen ebenso zuerst die vorhandenen Rezepte und darunter die Erstellung.

Der Tab Übersicht zeigt Schnellaktionen, Karten mit Kennzahlen und die Stammdaten in einer Leseansicht ohne Eingabefelder. „Bearbeiten“ öffnet das Formular an derselben Stelle. Speichern und „Abbrechen“ führen zurück in die Leseansicht; für ungespeicherte Änderungen gilt Abschnitt 3.15. Bei vorgemerkter Löschung entfällt „Bearbeiten“. Die Schnellaktionen sind „Termin anlegen“, „Sitzung anlegen“ und „Rechnung erstellen“ und wählen diesen Patienten vor. „Rechnung erstellen“ sehen nur Rollen, die Rechnungen ausstellen dürfen. Bei einem inaktiven Patienten sind „Termin anlegen“ und „Rechnung erstellen“ gesperrt und ein Hinweis nennt den Grund. Bei vorgemerkter Löschung entfallen die Schnellaktionen.

Der Tab Rechnungen zeigt die Rechnungen dieses Patienten mit Nummer, Datum, Fälligkeit, Titel, Betrag, Zahlungsstatus und einem Symbol für die PDF in der Spalte „Aktionen“. Filter nach Zahlungsstatus, Sortierung, Blättern, Trefferzahl, Summe und Hervorhebung folgen der Rechnungsliste aus Abschnitt 3.4. „Rechnung erstellen“ steht wie in der Übersicht zur Verfügung.

Die Kennzahlen sind: nächster Termin, letzter Termin, letzte Sitzung, offene Rechnungen und offene Anamnesen. Sie kommen mit demselben Abruf wie die Akte, der als Zugriff protokolliert wird. Jede Karte führt in den passenden Tab, die offenen Rechnungen mit dem Filter Zahlungsstatus offen. Offene Rechnungen zählen Rechnungen dieses Patienten mit Zahlungsstatus offen und nennen deren Bruttosumme. Ohne solche Rechnung ist der Wert 0. Offene Anamnesen sind zugewiesene Bögen mit Status „offen“ oder „begonnen“, also ohne abgeschlossene Version. Die Karte nennt ihre Anzahl und bis zu drei Bögen. Die letzte Sitzung ist das Datum der neuesten Sitzungsnotiz und bleibt leer, solange keine Sitzung existiert. Der nächste Termin ist der früheste Beginn ab jetzt, der letzte Termin der späteste Beginn davor. Beide nennen den Titel und öffnen den Termin. Bei einem extern geänderten Termin zählt die vorgeschlagene Zeit, sonst der bestätigte Beginn. Extern gelöschte und abgesagte Termine zählen nicht. Die Kennzahl bleibt leer, wenn kein solcher Termin existiert.

Jede Änderung schreibt ein AuditEvent mit dem Anzeigenamen der Sitzung als Akteur und dem Zeitpunkt. Der Verlauf steht auf der Detailseite.

Das Auswahlfeld für neue Termine liest `GET /api/patients/options` und erhält nur aktive Patienten. Die Rechnungserstellung sucht aktive Patienten nach einem Teil des Namens oder der E-Mail.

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
- Der Status kann auf abgerechnet oder zurück auf nicht abgerechnet gesetzt werden. Die Ausstellung einer Rechnung mit dieser Sitzung setzt den Status auf abgerechnet. Die Sitzung gehört danach höchstens einer Rechnung. Eine zweite Übernahme wird abgelehnt und nicht mehr angeboten, auch wenn der Status danach wieder auf nicht abgerechnet gestellt wird.
- Die Stornierung einer Rechnung (Abschnitt 3.4) setzt jede übernommene Sitzung wieder auf nicht abgerechnet und löst die Zuordnung. Die Sitzung lässt sich danach erneut abrechnen. Die Positionen der stornierten Rechnung und der Stornorechnung behalten die Kennung der Sitzung als Verlauf, und der Änderungsverlauf der Sitzung nennt die stornierte Rechnung.
- Die Abrechnung durch eine Ausstellung nennt im Änderungsverlauf die Rechnung. Rechnungsnummern im Verlauf sind Links auf die Rechnung. Frühere Einträge ohne Nummer bleiben unverändert.

Listen:

- Die Patientendetailseite zeigt die Sitzungen dieses Patienten, neueste zuerst: Datum absteigend, am selben Tag die spätere Startzeit zuerst, Sitzungen ohne Uhrzeit danach, bei Gleichstand die höhere Id zuerst.
- Die Übersicht „Nicht abgerechnete Sitzungen“ zeigt Sitzungen aller Patienten. Voreingestellt ist der Status nicht abgerechnet. Filter sind der Zeitraum von/bis einschließlich, ein Patient und der Status (nicht abgerechnet, abgerechnet, alle). Eine Seite hat 30 Zeilen. Sortierung: Datum absteigend, dann Patientenname aufsteigend, dann Id absteigend. Sortieren lässt sich auf- und absteigend nach Datum und nach Patientenname; bei Sortierung nach Patient folgt das neuere Datum zuerst.
- Beide Listen zeigen vom Inhalt höchstens zwei Zeilen. Eine Sitzung, die einer Rechnung zugeordnet ist, verlinkt in beiden Listen und auf ihrer Detailseite auf diese Rechnung. Solange nichts ausgewählt ist, erklärt ein Hinweis am gesperrten „Rechnung erstellen“, dass zuerst eine oder mehrere Sitzungen eines Patienten auszuwählen sind.
- Auf der Detailseite einer nicht abgerechneten Sitzung ohne zugeordnete Rechnung übergibt „Rechnung erstellen“ diese Sitzung an die Rechnungserstellung. Die Aktion steht nur Rollen zur Verfügung, die Rechnungen ausstellen dürfen.

Darstellung und Protokoll:

- Die Ansicht rendert den Inhalt als Markdown: Überschriften, Listen, fett, kursiv und Links. HTML im Inhalt wird nicht ausgeführt. Bilder werden nicht geladen. Bearbeitet wird der Inhalt im Editor (siehe „Editor für Sitzungsnotizen und Therapiepläne“).
- Anlegen, Ändern, der Statuswechsel und Löschen schreiben ein AuditEvent mit Akteur, Zeitpunkt und dem Stand davor und danach. Löschen entfernt die Sitzung. Das AuditEvent bleibt.
- Jeder angemeldete Mitarbeiter darf Sitzungen anlegen, ändern, als abgerechnet markieren und löschen. Das Patientenportal zeigt sie in dieser Fassung nicht.

#### Anamnese-Bögen

Ein Anamnese-Bogen ist eine Vorlage mit frei definierbaren Feldern. Die Administration pflegt die Vorlagen. Jeder angemeldete Mitarbeiter füllt sie bei einem Patienten aus.

Vorlage:

- Name, 1 bis 200 Zeichen, eindeutig ohne Groß- und Kleinschreibung.
- Aktiv oder inaktiv. Eine neue Vorlage ist aktiv. Der Schieberegler speichert sofort.
- Mindestens ein Feld, höchstens 40. Die Reihenfolge ist die Reihenfolge im Bogen.

Im Editor der Vorlage lässt sich jedes Feld einzeln ein- und ausklappen. Gespeicherte Felder sind zunächst eingeklappt, ein neues Feld ist aufgeklappt. Die Kopfzeile zeigt Nummer, Beschriftung, Feldtyp und die Pflichtangabe. Verschieben und Entfernen haben eine Beschriftung oder einen Tooltip und eine Klickfläche von mindestens 36 × 36 Pixeln. „Speichern“ läuft am unteren Rand mit. Enthält ein eingeklapptes Feld beim Speichern eine fehlende oder ungültige Angabe, klappt es auf.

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

Die Patientenseite zeigt alle Anamnesen dieses Patienten, neueste zuerst: Datum absteigend, am selben Tag die höhere Id zuerst. Die Zeile zeigt Datum, Vorlagenname, Status und einen Auszug der ersten gefüllten Textantwort. Der Status ist „in der Praxis ausgefüllt“, „offen“, „begonnen“ oder „beendet am“ mit dem Tag der letzten abgeschlossenen Version. Liegt nach dem ersten Abschluss eine weitere Version vor oder weicht der aktuelle Stand von der letzten Version ab, steht zusätzlich „geändert am“ mit dem Zeitpunkt der letzten Änderung. Bei offenen und begonnenen Bögen stehen das Datum der Zuweisung und das Ablaufdatum des Portal-Links.

Die Detailseite einer Anamnese zeigt denselben Status als Kennzeichnung, bei einer späteren Änderung zusätzlich „geändert am“. Kurze Antworten stehen in zwei Spalten, lange oder mehrzeilige über die volle Breite, auf schmalen Displays in einer Spalte. Bei einem zugewiesenen Bogen nennt sie den Stand des Portal-Links: gültig bis, eingelöst am oder abgelaufen am. Maßgeblich ist der jüngste gültige, sonst der zuletzt versendete Link dieses Patienten. Die Versionen bleiben die Änderungshistorie; zwei Stände lassen sich gegenüberstellen.

Anlegen und Ändern einer Vorlage, der Aktiv-Schalter, Anlegen und Ändern einer ausgefüllten Anamnese, die Zuweisung an einen Patienten, das erneute Senden des Links und „Anamnese beendet“ schreiben ein AuditEvent mit Akteur, Zeitpunkt und dem Stand davor und danach. Eine unveränderte Speicherung schreibt keins. Das sofortige Speichern einzelner Antworten im Portal schreibt keins. Jeder angemeldete Mitarbeiter darf Anamnesen anlegen, ändern und zuweisen. Vorlagen pflegt nur die Rolle Administrator.

**Zuweisung an den Patienten**

Ein angemeldeter Mitarbeiter weist eine aktive Vorlage einem Patienten zu. Dabei entsteht eine Anamnese mit leeren Antworten. Name und Felder werden festgehalten. Das Datum ist der Tag der Zuweisung in Europe/Berlin. Dieselbe Vorlage darf mehrfach zugewiesen werden. Eine inaktive Vorlage ist nicht zuweisbar. Deaktivieren des Patienten lässt die Zuweisung bestehen.

Die E-Mail des Patienten muss gültig sein. Fehlt sie oder ist sie ungültig, wird die Zuweisung abgelehnt. Es entsteht keine Anamnese und es geht keine Mail hinaus.

Ist die Adresse gültig, geht eine E-Mail mit einem persönlichen Link zur Portal-Anmeldung hinaus. Der Link gilt sieben Tage und nur einmal. Die Mail sagt im Standardtext, dass der Link nur einmal gilt und der Patient den Bogen später über die Anmeldung mit seiner E-Mail-Adresse wieder öffnet, sobald der Zugang eingerichtet ist. Er meldet genau diesen Patienten an. Die Sitzung ist von der Mitarbeiter-Sitzung getrennt und folgt der konfigurierten Gültigkeit. Steht in der Konfiguration eine öffentliche Adresse, verwendet der Link diese, sonst die Adresse des Aufrufs.

Schlägt der Versand fehl, wird die Zuweisung nicht gespeichert. Ist der Versand-Debugmodus an, schreibt die Anwendung die Mail nach `/_debug/` und behandelt sie als zugestellt.

Auf der Detailseite eines zugewiesenen Bogens sendet „Link erneut senden“ dieselbe Mail mit einem neuen Link. Vorher fragt die Anwendung nach und nennt die Empfängeradresse. Hat sich die Adresse seit der Rückfrage geändert, wird nichts versendet. Es gelten dieselben Regeln für Rechte, E-Mail-Adresse, Gültigkeit, Löschvormerkung und Debugmodus wie bei der Zuweisung. Antworten und Versionen bleiben unverändert. Bisherige Links des Patienten behalten ihre Gültigkeit. Schlägt der Versand fehl, entsteht kein neuer Link. Gespeichert wird nur der Hash des Links; kopieren lässt er sich in der Oberfläche nicht.

**Ausfüllen im Portal**

Das Portal zeigt diesem Patienten nur die ihm zugewiesenen Anamnesen. Die Seite ist auf schmalen Displays in einer Spalte bedienbar. Felder, Auswahl und die Schaltfläche bleiben ohne seitliches Verschieben erreichbar.

Jede Änderung einer Antwort wird sofort gespeichert. Während des Ausfüllens gibt es keinen Speichern-Button. Pflichtfelder dürfen leer bleiben, bis der Patient den Bogen abschließt. Ein gesetzter Wert muss zum Feldtyp passen. Das sofortige Speichern legt keine Version an.

Abschließen ist erst möglich, wenn jede Pflichtantwort gefüllt ist. Die Oberfläche markiert leere Pflichtfelder mit einer verständlichen deutschen Meldung und setzt den Fokus auf das erste fehlende Feld. Die Schnittstelle lehnt den Abschluss mit leeren Pflichtfeldern ab. Die Rückfrage nennt nur noch leere optionale Felder als Hinweis.

Die Schaltfläche „Bogen abschließen und an die Praxis senden“ fragt nach und übernimmt den aktuellen Stand als neue Version mit Zeitstempel. Danach erscheint die Meldung „Vielen Dank. Ihre Angaben sind bei der Praxis angekommen.“ Der Bogen ist schreibgeschützt. „Angaben ändern“ öffnet ihn wieder; währenddessen speichert das Portal die Antworten wieder sofort, die Praxis sieht den bisherigen abgeschlossenen Stand als letzte Version. Erneutes Abschließen sendet die neue Fassung als weitere Version. Bereits abgeschlossene Bögen in der Datenbank bleiben lesbar und folgen denselben Regeln: nach dem Abschluss schreibgeschützt, änderbar erst nach „Angaben ändern“. Akteur des AuditEvents ist der Name des Patienten. Fehlt der Bogen, fehlt auch die Schaltfläche.

Mitarbeiter sehen an der Anamnese die Versionen mit Zeitstempel. Zwei Versionen lassen sich gegenüberstellen. Geänderte Antworten sind hervorgehoben. Vor der zweiten Version gibt es keinen Vergleich. Nach einem weiteren Abschluss steht „geändert am“ mit dem Zeitpunkt der neuen Version. Solange der Patient nach „Angaben ändern“ noch nicht erneut abgeschlossen hat, kann der aktuelle Stand von der letzten Version abweichen; die Detailseite weist darauf hin. Eine vom Mitarbeiter selbst ausgefüllte Anamnese hat keine solchen Versionen.

#### Therapiepläne

Ein Therapieplan gehört zu genau einem Patienten. Deaktivieren des Patienten lässt die Pläne bestehen. Neue Pläne sind weiter möglich. Der Patient lässt sich danach nicht wechseln.

Pflichtfelder:

- Titel, 1 bis 200 Zeichen.
- Datum: Kalendertag, nicht vor dem 1. Januar 1900 und nicht nach dem heutigen Tag in Europe/Berlin.
- Inhalt: Freitext, mindestens ein Zeichen, höchstens 20 000 Zeichen.

Die Ansicht rendert den Inhalt als Markdown wie bei der Sitzungsnotiz. HTML wird nicht ausgeführt. Bilder werden nicht geladen. Bearbeitet wird der Inhalt im selben Editor.

Die Patientenseite zeigt alle Therapiepläne dieses Patienten, neueste zuerst: Datum absteigend, am selben Tag die höhere Id zuerst.

Anlegen und Ändern schreiben ein AuditEvent mit Akteur, Zeitpunkt und dem Stand davor und danach. Eine unveränderte Speicherung schreibt keins. Jeder angemeldete Mitarbeiter darf Therapiepläne anlegen und ändern. Das Patientenportal zeigt sie in dieser Fassung nicht. Hartes Löschen gibt es in dieser Fassung nicht.

#### Editor für Sitzungsnotizen und Therapiepläne

Der Inhalt von Sitzungsnotizen und Therapieplänen wird in einem gemeinsamen Editor bearbeitet. Die Formatierung ist beim Schreiben sichtbar und wird über eine Werkzeugleiste gesetzt. Der Editor ist deutschsprachig, übernimmt die Farben aus dem Erscheinungsbild und wird erst geladen, wenn ein Formular ihn zeigt. Gespeichert wird weiterhin Markdown. Terminnotizen bleiben reiner Text.

- Erlaubte Formate stehen in `/config/config.yaml`, getrennt unter `editor.sitzungen` und `editor.therapieplaene`. Wählbar sind `ueberschriften`, `listen` (Aufzählung und nummerierte Liste), `fett`, `kursiv` und `links`. Fehlt der Abschnitt oder der Eintrag eines dieser Bereiche, gelten alle fünf. Für Rechnungspositionen gilt `editor.rechnungen` (Abschnitt 3.4), für Vorlagen, Zusatztext und Rezepttext `editor.vorlagen` (Abschnitt 3.9). Eine leere Liste erlaubt keine Formatierung. Ein unbekannter Wert verhindert den Start.
- Die Oberfläche erhält die Formate nur nach Anmeldung als Mitarbeiter.
- Nur die erlaubten Formate stehen in der Werkzeugleiste und über Kürzel zur Verfügung. Bilder, Tabellen, Code und HTML bietet der Editor nicht an.
- Wird ein Inhalt ohne Änderung gespeichert, bleibt der gespeicherte Text Zeichen für Zeichen gleich. Vorhandene Überschriften, Listen, fette und kursive Stellen und Links bleiben auch dann erhalten, wenn das Format inzwischen abgeschaltet ist.
- Enthält ein bestehender Inhalt Markdown, das der Editor nicht darstellen kann (z. B. Zitate, Code, Trennlinien, Bilder oder HTML), öffnet er sich als Markdown-Textfeld, damit nichts verloren geht.
- Einfache Zeilenumbrüche innerhalb eines Absatzes bleiben im Editor, in der Ansicht und in den Auszügen der Listen sichtbar. Leerzeilen erscheinen im Auszug als ein Umbruch.
- Auszüge in den Listen entfernen nur Markdown-Syntax. Maskierte Zeichen wie `\*` erscheinen als das Zeichen selbst, ohne Backslash.

### 3.3 Termine & CalDAV

Termine werden in der Anwendung verwaltet und per CalDAV mit einem Kalender synchronisiert. Solange ein Termin extern gelöscht ist, entsteht keine Erinnerungsaufgabe.

**Termineinstellungen**

Die Administration legt unter Termineinstellungen zwei Werte fest. Beide sind klar beschriftet und werden zusammen mit der Wochenkapazität (Abschnitt 3.10) mit „Speichern“ übernommen. Eine Änderung schreibt ein AuditEvent.

- Standardlänge neuer Termine in Minuten. Voreinstellung 60. Zulässig sind ganze Zahlen von 1 bis 1440. 0 und negative Werte werden abgelehnt.
- Erinnerungszeitraum in Kalendertagen vor dem Termin. Voreinstellung 1. Zulässig sind ganze Zahlen von 1 bis 30.

Beim Anlegen eines Termins schlägt die Oberfläche das Ende als Beginn plus Standardlänge vor. Das Ende bleibt änderbar. Fehlt beim Setzen des Beginns ein gültiges Ende, gilt dieselbe Standardlänge. Eine Änderung der Standardlänge ändert bestehende Termine nicht.

**Terminerinnerungen**

Ein Job prüft alle 15 Minuten in Europe/Berlin. Er versendet eine E-Mail an den Patienten, sobald der Berliner Kalendertag den Erinnerungstag erreicht oder überschritten hat und der Beginn noch nicht erreicht ist. Der Erinnerungstag ist der Berliner Kalendertag des Beginns minus den gespeicherten Erinnerungszeitraum. Nur bestätigte Termine erhalten eine Erinnerung. Extern geänderte, extern gelöschte und abgesagte Termine erhalten keine. Jeder Termin erhält höchstens eine Erinnerung je Beginn. Ändert sich der Beginn, darf erneut erinnert werden. Im Versand-Debugmodus liegt die Mail unter `/_debug/`. Schlägt der Versand fehl, bleibt die Erinnerung offen und der nächste Lauf versucht sie erneut. „Jetzt ausführen“ in den Termineinstellungen ist ein sekundärer Button und fragt vorher nach. Der Dialog nennt die Anzahl der fälligen Erinnerungen, soweit sie bekannt ist.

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
- `cancelled` (abgesagt)

Die Übersicht zeigt Termine ab heute in Europe/Berlin, 30 Zeilen, Beginn aufsteigend. Filter sind Zeitraum, Patient, Status und die Schnellwahl Kommende, Vergangene oder Alle. Ohne Datumsfilter und bei Kommende lautet die Zählzeile „Termine ab heute“. Bei einem Datumsfilter lautet sie „Termine im gewählten Zeitraum“. Die Liste lädt erst, wenn Von und Bis leer oder vollständige Kalendertage ab 1900 sind. Die Übersicht schaltet zwischen Woche, Tag und Liste. Die letzte Wahl bleibt im Browser. Die Tagesansicht blättert mit „Vorheriger Tag“ und „Nächster Tag“ um einen Tag, bietet eine Datumsauswahl und nennt in der Kopfzeile den gewählten Tag mit Wochentag, etwa „Montag, 18.01.2027“. Die Reihenfolge der Navigation bleibt: zurück, „Heute“, Auswahl, vor. Ein Klick auf einen Termin öffnet ihn. Ein Klick auf eine freie Zeit öffnet „Termin anlegen“ mit diesem Beginn. Ein extern geänderter Termin steht in Liste und Kalender zur letzten bestätigten Zeit, bis die Änderung übernommen oder abgelehnt ist. „Heute“ steht neben der Kalenderwochen-Wahl, auch beim Anlegen und Ändern. Der Tab Termine der Patientenseite schaltet zwischen „Kommende“, „Vergangene“ und „Alle“. Voreingestellt ist „Kommende“ mit den Terminen ab heute in Europe/Berlin, Beginn aufsteigend. „Vergangene“ zeigt die Termine vor heute, „Alle“ beide, jeweils den spätesten Beginn zuerst. Auswahl und Seite stehen in der Adresse.

Wochen- und Tageskalender zeigen durchgezogene Stundenlinien und Trennlinien zwischen den Tagen. Ihre Farbe wird aus dem Erscheinungsbild abgeleitet und hebt sich innerhalb und außerhalb der Kalenderzeiten ab.

Ist kein CalDAV-Kalender eingerichtet, erscheint kein Hinweis, der Termin sei noch nicht im Kalender. Ist einer eingerichtet und der bestätigte Termin noch nicht geschrieben, lautet der Hinweis „Noch nicht mit dem externen Kalender abgeglichen.“ und nennt den letzten erfolgreichen Abgleich, soweit einer vorliegt.

Ein bestätigter Termin lässt sich absagen, getrennt vom Löschen. Der Status wird `cancelled` (abgesagt). Pflicht ist die Angabe, ob der Patient oder die Praxis absagt. Der Grund ist optional und hat höchstens 500 Zeichen. Abgesagte Termine erscheinen in Liste und Kalender abgesetzt, im Kalender mit gestricheltem Rahmen, durchgestrichenem Titel und gut lesbarer Schrift, zählen nicht als Überschneidung, erzeugen keine Erinnerung und sind nicht der nächste Termin. Das Portal zeigt sie nicht. Beim Absagen entfernt die Anwendung den Eintrag aus dem CalDAV-Kalender, soweit er dort steht. Der Abgleich schreibt einen abgesagten Termin nicht erneut und legt dafür keine Aufgabe an. Ein abgesagter Termin lässt sich nicht ändern.

„Termin anlegen“ auf der Patientenseite öffnet das Formular mit diesem Patienten vorausgewählt. Der Patient bleibt änderbar. Ohne diesen Einstieg bleibt die Auswahl leer.

Beim Anlegen und Ändern zeigt die Oberfläche eine Wochenansicht in Europe/Berlin mit Kalenderwochen-Auswahl und der Schaltfläche „Heute“. Sichtbar sind die belegenden Termine der Woche: bestätigt mit der bestätigten Zeit, extern geändert mit der letzten bestätigten Zeit und der Markierung „extern geändert“. Die vorgeschlagene neue Zeit erscheint höchstens als blasser, gestrichelter Vorschlag. Extern gelöschte Termine erscheinen nicht. Abgesagte Termine erscheinen abgesetzt und zählen nicht als Überschneidung. Externe Kalendereinträge erscheinen als rein optische Blocker, öffnen keine Detailseite und lösen kein Anlegen aus. Ein Klick auf einen externen Blocker bleibt ohne Wirkung. Eigene exportierte Termine erscheinen nicht zusätzlich als externer Blocker, auch wenn der entfernte Kalender UID oder Pfad neu schreibt. Auf breiten Bildschirmen stehen Formular und Kalender nebeneinander, auf schmalen zuerst das Formular. Der Kalender bleibt in der Höhe begrenzt und zeigt die üblichen Praxiszeiten. Ein Klick auf eine freie Zeit setzt den Beginn; fehlt ein gültiges Ende oder liegt es nicht nach dem Beginn, gilt die Standardlänge aus den Termineinstellungen. Überlappt der Entwurf einen anderen belegenden Termin, sind die betroffenen Termine hervorgehoben und eine Warnung erscheint. Speichern bleibt nach Bestätigung möglich. Die Anlage und das Ändern bleiben ohne Kalenderansicht möglich, auch wenn die Wochenansicht nicht geladen werden kann. Auf schmalen Displays bleibt die Ansicht bedienbar, mit Tageswahl innerhalb der Woche.

Jeder angemeldete Mitarbeiter darf Termine anlegen, ändern und externe Änderungen entscheiden. Anlegen, Ändern, die Entscheidung und der erkannte externe Wechsel schreiben ein AuditEvent. Der Abgleich selbst ist der Akteur „CalDAV-Abgleich“. Der Änderungsverlauf zeigt nur Felder, deren Wert sich geändert hat. Leere Werte gelten dabei als gleich. Speichern ohne Änderung schreibt kein AuditEvent, und Einträge ohne Änderung erscheinen nicht. „Zur Kenntnis nehmen“ steht als eigene Aktion im Verlauf. Eine Absage nennt, wer abgesagt hat, und den Grund.

**CalDAV-Zugang**

Die Administration speichert genau einen Kalender über CalDAV: URL der Kalendersammlung, Benutzer und Passwort. Die Seite heißt „Kalender (CalDAV)“ und nennt ein Beispiel einer Kalenderadresse. Das Passwort wird mit dem Schlüssel aus der Konfiguration verschlüsselt. Die Oberfläche und die Leseschnittstelle zeigen es nicht, nur ob eines gespeichert ist. Ein leeres Passwort beim Speichern lässt das bisherige unverändert. Ein Verbindungstest prüft die Sammlung und gibt keinen Geheimtext zurück.

**Synchronisation**

Jeder Termin hat eine stabile UID. Der Abgleich schreibt und liest genau diese UID, dadurch entsteht kein zweiter Termin. Ein bestätigter Termin, der lokal neuer ist als der letzte erfolgreiche Versand, wird per PUT geschrieben. Ist der Kalender nicht eingerichtet, bleibt der Termin lokal und wird nachgereicht.

Ein periodischer Job prüft den Kalender alle 15 Minuten in Europe/Berlin. Der Job ist aus, bis ein Administrator den Schieberegler einschaltet. „Jetzt synchronisieren“ startet denselben Abgleich auch bei ausgeschaltetem Zeitplan. Jeder Lauf schreibt ein Protokoll mit Erfolg, Warnungen oder Fehler. Das Protokoll ist eingeklappt. Die Zusammenfassung nennt Zeitpunkt und Status des letzten Laufs und hebt einen Fehler hervor.

Der iCalendar-Parser liest Windows- und Anzeige-Zeitzonen, gequotete Parameter, `VTIMEZONE`, verschachtelte `VALARM` und `DURATION` mit Vorzeichen oder Wochen. Scheitert das Lesen, nennt die Warnung den konkreten Grund, etwa eine unbekannte Zeitzone. Fehlt der eigene Eintrag unter dem gespeicherten Pfad, sucht der Abgleich ihn über die UID, bevor er eine externe Löschung annimmt.

Unter Administration → Kalender stellt der Administrator ein, wie weit zurückliegende Termine importiert und exportiert werden: nur ab heute, 1 Woche, 2 Wochen, 1 Monat oder 3 Monate. Standard ist 1 Monat. Zukünftige Termine gehen vollständig in beide Richtungen. Vergangene Termine außerhalb dieses Fensters werden nicht neu exportiert und nicht importiert. Bereits exportierte vergangene Termine bleiben im externen Kalender.

Der Abgleich liest den angebundenen Kalender per `REPORT calendar-query` und speichert fremde Einträge lokal. Die Kalenderansicht liest nur diesen Zwischenspeicher. Eigene UIDs der Form `hp-…@praxis` erscheinen nicht doppelt. Ganztägige Termine belegen den Berliner Tag. Wiederholungen `DAILY`, `WEEKLY` und `MONTHLY` werden im Fenster aufgelöst, einschließlich `EXDATE` und `RECURRENCE-ID`. Abgesagte Einträge und Einträge mit `TRANSP:TRANSPARENT` erscheinen nicht als Blocker. Importierte Einträge sind strikt nur lesend: die Praxisverwaltung ändert, löscht oder schreibt sie niemals zurück. Ist der externe Kalender nicht erreichbar, bleibt der letzte Zwischenspeicher und der Fehler steht im Protokoll. Die Seite zeigt den Zeitpunkt des letzten erfolgreichen Imports.

Die angezeigten Kalenderzeiten stellt der Administrator unter Administration → Termineinstellungen je Wochentag ein: Beginn, Ende oder geschlossen. Standard ist Montag bis Sonntag 7 bis 20 Uhr. Das Ende muss nach dem Beginn liegen. Die Uhrzeit lässt sich im 24-Stunden-Format eintippen, auch ohne Doppelpunkt, oder aus einer Liste in 15-Minuten-Schritten wählen. Ungültige Werte und ein Ende vor dem Beginn nennen den Fehler am Feld. Das ganze Wochentags-Raster einschließlich „geschlossen“ wird mit einem eigenen „Speichern“ übernommen, sobald alle Werte gültig sind. Jeder Mitarbeiter liest die Werte, nur der Administrator ändert sie. Die Wochenansicht reicht vom frühesten Beginn bis zum spätesten Ende der angezeigten Tage; Zeiten außerhalb der Zeiten eines Tages sind in dessen Spalte gedämpft. Die Tagesansicht zeigt die Zeiten des gewählten Tages. Ein geschlossener Tag ist in der Woche ausgegraut; die Tagesansicht nennt den Hinweis. Termine außerhalb der eingestellten Zeiten bleiben sichtbar.

Erkennung, sobald der Termin schon einmal im Kalender stand:

- Verschiebung: etag, sonst SEQUENCE oder Last-Modified, weicht ab und Beginn oder Ende unterscheiden sich von der letzten bestätigten Zeit. Der Status wird `externally_changed`, der Vorschlag wird gespeichert, eine offene Aufgabe der Art `moved` entsteht.
- Löschung: der Eintrag fehlt. Der Status wird `externally_deleted`, eine offene Aufgabe der Art `deleted` entsteht. Es entsteht keine Aufgabe für eine Erinnerung.
- Weicht nur etag, SEQUENCE oder Last-Modified ab, die Zeit aber nicht, wird die Revision gespeichert und keine Aufgabe angelegt.

Eine zweite Ausführung legt weder einen weiteren Termin noch eine zweite offene Aufgabe an. Liegt schon eine offene Aufgabe, wird sie bei einer erneuten Verschiebung aktualisiert. Ein extern gelöschter Termin wird nicht erneut in den Kalender geschrieben.

**Entscheidung**

Offene Aufgaben stehen unter „Kalenderkonflikte“. Die Adresse bleibt `/aufgaben`. Der Eintrag in der Navigation zeigt die Anzahl offener Einträge, sobald mindestens einer offen ist. Die Seite nennt die Anzahl ebenfalls und erklärt ohne Einträge, dass sie entstehen, wenn ein Termin im externen Kalender verschoben oder gelöscht wird.

Solange der Status nicht bestätigt ist, gilt der Termin nicht als bestätigt.

- Übernehmen: die vorgeschlagene Zeit wird die bestätigte Zeit. Der Kalender behält den verschobenen Eintrag.
- Ablehnen: die bisherige Zeit bleibt, der Kalender wird auf diese Zeit zurückgeschrieben, der Status wird bestätigt.
- Manuell anpassen: die eingegebene Zeit wird gespeichert, in den Kalender geschrieben und der Status wird bestätigt.
- Reaktivieren: nur nach externer Löschung. Der Termin wird wieder bestätigt und in den Kalender geschrieben.
- Zur Kenntnis nehmen: nur nach externer Löschung. Die Aufgabe schließt, der Termin bleibt gelöscht und wird nicht in den Kalender geschrieben.

Schlägt das Zurückschreiben fehl, bleibt der bisherige Status bestehen.

### 3.4 Rechnungen

Die technische Strecke folgt OIM: PDF mit Briefbogen und GiroCode, YAML-Archiv, Mail, Versand-Debugmodus und ZUGFeRD, das sich abschalten lässt. Der öffentliche Download verlangt einen Code per Mail. Die angemeldete Ansicht im Patientenportal steht in Abschnitt 3.5. GebüH-Automatik gehört nicht zu dieser Fassung. Die Übersicht nicht abgerechneter Sitzungen bleibt die Liste aus Abschnitt 3.2.

**Aussteller und Berechtigung**

Die Praxis ist die Ausstellerin. Name, Straße, PLZ und Ort stehen auf der Rechnung. E-Mail und Telefon der Praxis sind optional. Die Praxisdaten pflegt nur die Administration, nicht das Rechnungsformular. Administrator und Heilpraktiker stellen aus, stornieren und versenden Erinnerungen. Der Assistent sieht Rechnungen und lädt die PDF, stellt aber nicht aus, storniert nicht und erinnert nicht. Fehlen Name, Straße, PLZ oder Ort, lehnt die Ausstellung ab und verweist auf die Praxisdaten.

**Rechnung**

Eine Rechnung gehört zu einem aktiven Patienten mit gültiger E-Mail. Die Patientenauswahl sucht aktive Patienten nach einem Teil des Namens oder der E-Mail. „Patient wechseln“ steht neben dem gewählten Patienten. Sie hat einen Titel und mindestens eine, höchstens 40 Positionen. Das Ausstellungsdatum ist der heutige Tag in Europe/Berlin. Die Nummer folgt dem Nummernkreis aus der Administration. Das Muster darf die Variablen `{nummer}`, `{jahr}`, `{monat}` und `{tag}` enthalten. `{nummer}` ist die laufende Zahl, standardmäßig vierstellig; `{nummer:n}` setzt die Stellenzahl. Die Voreinstellung ist `RE-{jahr}-{nummer}` und ergibt weiter `RE-2026-0001`. Enthält das Muster `{jahr}`, beginnt die laufende Zahl in jedem Kalenderjahr neu, sonst läuft sie fort. Die Startnummer gilt für die erste Rechnung dieses Kreises, Standard 1. Wird die Startnummer später höher gesetzt als die zuletzt vergebene Zahl, beginnt die nächste Rechnung bei der Startnummer. Eine bereits vergebene Nummer wird nicht erneut verwendet. Das Muster ergibt 1 bis 40 Zeichen aus Buchstaben, Ziffern, Punkt, Unterstrich und Bindestrich. Eine Lücke nach einem fehlgeschlagenen Versand ist zulässig. Das Zahlungsziel kommt aus der Administration, Standard 14 Tage, zulässig 0 bis 365. Das Rechnungsformular zeigt die gespeicherten Praxisdaten nur lesend. Menge und Einzelpreis nehmen Komma oder Punkt als Dezimaltrennzeichen. Am Preisfeld steht die Einheit „€“, bei Zeitabrechnung „€/Std.“. Vor dem Ausstellen zeigt die Oberfläche Zeilensummen, Netto, MwSt. und Gesamtbetrag und fragt Patient, E-Mail und Betrag nach.

**Position**

Eine Position hat Text, Menge, Einheit und Einzelpreis. Der Einzelpreis ist netto, mit zwei Nachkommastellen, nicht negativ. Nur die Stornorechnung trägt negative Beträge. Die Menge ist größer als null und hat höchstens sechs Nachkommastellen. Komma und Punkt gelten als Dezimaltrennzeichen. Die Einheit hat höchstens 20 Zeichen. Fehlt sie, gilt „Stück“. Die PDF gibt die Menge mit deutschem Dezimalkomma aus.

Eine Position kann eine nicht abgerechnete Sitzung desselben Patienten übernehmen. Mehrere Sitzungen desselben Patienten dürfen auf einer Rechnung stehen; jede Sitzung ist eine eigene Position mit eigener Abrechnungsart. Das Formular zeigt die offenen Sitzungen mit Kontrollkästchen und „Alle auswählen“. Jede Sitzung nennt Datum, Dauer und einen einzeiligen Auszug ihres Inhalts ohne Markdown-Syntax, höchstens 80 Zeichen. „Ausgewählte übernehmen“ legt je gewählter Sitzung eine Position an. Die Sitzungsliste am Patienten und die Übersicht nicht abgerechneter Sitzungen können ausgewählte Sitzungen eines Patienten an die Rechnungserstellung übergeben. Dasselbe gilt für die Detailseite einer Sitzung. Sitzungen verschiedener Patienten lassen sich dort nicht gemeinsam abrechnen.

Beim Übernehmen wählt der Anwender je Position „Pauschal“ oder „Nach Zeit“. Pauschal: Menge 1, Einheit „Sitzung“, Preis je Sitzung. Nach Zeit: Einheit „Std.“, Menge aus der Dauer in Stunden, Preis als Stundensatz. Die Menge bleibt gesperrt. Die Stundenmenge wird kaufmännisch auf zwei Nachkommastellen gerundet (Minuten geteilt durch 60) und so gespeichert. Ein kurzer Hinweis an der Position erklärt die Rundung. Die Dauer in Minuten bleibt in der Beschreibung. Der Betrag ist die gerundete Menge mal Stundensatz, auf Cent gerundet, damit Menge mal Einzelpreis den Betrag ergibt. Beispiel: 50 Minuten bei 80,00 € je Stunde ergeben 0,83 Std. und 66,40 €. Formular und PDF zeigen dieselben Werte, die Menge mit deutschem Dezimalkomma. Auch vorbelegte Preise stehen im Formular mit Komma. Der vorgeschlagene Text beginnt mit „Behandlung am TT.MM.JJJJ (N Min.)“ als eigener erster Zeile. Darunter folgt der vollständige Inhalt der Sitzung (siehe „Positionstext“). Der Text und der Preis bleiben änderbar. Das Formular zeigt den Betrag neben dem Preis. „Entfernen“ steht auch bei nur einer Position und fragt nach, sobald die Position Inhalt hat. Eine leere, unveränderte Position verschwindet ohne Rückfrage. Unter Administration → Rechnungseinstellungen stellt der Administrator die Standard-Abrechnungsart und optional einen Standardpreis je Sitzung sowie einen Standard-Stundensatz ein. Beide Preise stehen dort mit Komma und tragen die Einheit „€“ bzw. „€/Std.“.

Mit der Ausstellung wird jede übernommene Sitzung abgerechnet. Ist sie schon abgerechnet oder schon einer Rechnung zugeordnet, lehnt die Anwendung die Übernahme ab. Bereits ausgestellte Rechnungen und ihre PDF bleiben unverändert.

**Positionstext**

Der Text jeder Position, auch einer manuellen, wird im selben Editor bearbeitet wie Sitzungsnotizen und als Markdown gespeichert. Im Rechnungsformular ist der Editor kompakt. Eingaben im Editor gelten als ungespeicherte Änderungen.

- Die erlaubten Formate stehen in `/config/config.yaml` unter `editor.rechnungen`. Fehlt der Eintrag, gelten `fett`, `kursiv` und `listen`.
- Beim Übernehmen einer Sitzung bleiben Absätze, einfache Zeilenumbrüche und die erlaubten Formate erhalten. Nicht erlaubte Überschriften werden zu fetten Absätzen, nicht erlaubte Links zu Text. Zitate, Code und HTML werden als Text übernommen. Der Inhalt wird nie gekürzt.
- Der Text hat mindestens ein und höchstens 30 000 Zeichen: die 20 000 Zeichen einer Sitzungsnotiz und 10 000 Zeichen Reserve für Kopfzeile und Umwandlung. Die Anwendung nimmt Anfragen mit 40 solchen Positionen an. Nur ein manuell bearbeiteter Text über dieser Grenze führt zu einer Meldung am Feld. Der unveränderte Vorschlag aus einer Sitzung wird immer angenommen.
- Detailseite, PDF-Vorschau, PDF und Stornorechnung zeigen dieselbe Formatierung. Das Patientenportal zeigt sie in der PDF der Rechnung. Links erscheinen als Text.
- In der PDF behält die Positionstabelle ihre festen Spaltenbreiten. Eine Position, die länger als eine Seite ist, läuft über beliebig viele Seitenumbrüche. Der Text bleibt vollständig und innerhalb des Inhaltsbereichs. Menge, Einheit und Beträge stehen am Anfang der Position.
- ZUGFeRD-XML und YAML enthalten den Text ohne Markdown-Syntax, aber mit Zeilenumbrüchen und Listenpunkten.
- Je Position wird gespeichert, ob der Text Markdown ist. Positionen aus Rechnungen vor dieser Fassung bleiben reiner Text, auch in einer späteren Stornorechnung. Zeichen wie „*“ oder „#“ erscheinen dort unverändert.

**Umsatzsteuer**

Heilbehandlungen sind umsatzsteuerfrei (§ 4 Nr. 14 Buchst. a UStG). Eine Position weist standardmäßig keine MwSt. aus. In der Administration lässt sich MwSt. auf einzelnen Positionen erlauben oder sperren. Der Schalter ist standardmäßig an, die Position selbst bleibt aus. Ist er an, kann eine Position 19 % tragen. Die Steuer wird je Steuersatz auf die Nettosumme dieses Satzes gerechnet und kaufmännisch auf Cent gerundet, halbe Cent weg von null. Steuerfreie und steuerpflichtige Positionen stehen auf derselben Rechnung mit getrennten Summen.

Kleingewerbe nach § 19 UStG ist ein Schalter in der Administration, standardmäßig aus. Ist er an, weist keine Position MwSt. aus und die Rechnung nennt § 19 UStG. Ist er aus und eine Position steuerfrei, nennt die Rechnung § 4 Nr. 14 Buchst. a UStG.

**Ausstellung**

Die Ausstellung speichert die Rechnung und schreibt PDF und YAML. Der Dialog vor dem Ausstellen nennt die E-Mail-Adresse des Patienten und hat das Kontrollkästchen „Per E-Mail senden“, das standardmäßig an ist. Mit ihm versendet die Ausstellung die Mail mit dem Download-Link. Ohne Versand braucht die Ausstellung kein SMTP; die gültige E-Mail des Patienten bleibt Pflicht. Die Rechnung lässt sich später auf der Detailseite versenden. Fehlt eine gültige E-Mail, weist der Dialog darauf hin und die Ausstellung ist gesperrt. Schlägt der Versand fehl, entsteht keine Rechnung und keine Sitzung wird abgerechnet. Im Versand-Debugmodus geht keine Mail an die Patientenadresse. PDF und YAML liegen dann unter `{Rechnungen}/_debug/{Jahr}/`, die Mail unter `/_debug/`. Sonst liegen PDF und YAML unter `{Rechnungen}/{Jahr}/` und die Mail geht an die Patientenadresse.

Das YAML hat Version 1 und enthält Aussteller, Patient, Positionen, Steuersätze und Summen. Die PDF folgt dem Rechnungslayout aus Abschnitt 3.12: Formatgröße, Adressfeld, Datenblock, Inhaltsbeginn, GiroCode und Seitenzahl stehen am gespeicherten Stand. Die Beschreibung ist die breiteste Spalte der Positionstabelle, die Zahlenspalten bleiben so schmal wie nötig. Der Rechnungstext verwendet die gewählte Schriftfamilie aus Abschnitt 3.12, sonst die bisherige Standardschrift. Liegt ein Briefbogen der ersten Seite vor, liegt er unter dem Inhalt. Fehlt er, entsteht der Briefbogen aus den Praxisdaten; ein vorhandenes Praxis-Logo steht darauf. Die Folgeseite nutzt ihren eigenen Bogen, sonst den der ersten Seite, sonst denselben gezeichneten Bogen. Liegen Kontoinhaber, IBAN, BIC und ein positiver Bruttobetrag vor, enthält sie einen GiroCode nach EPC069-12. ZUGFeRD ist standardmäßig aus. Ist es an, hängt die Anwendung `factur-x.xml` im Profil EN 16931 an die PDF. Dafür brauchen Praxis und Patient eine Anschrift. Bankverbindung, USt-IdNr., Nummernkreis und Startnummer liegen in der Administration. Eine bereits ausgestellte PDF bleibt unverändert.

**Vorschau**

„Vorschau“ bei den Aktionen neben „Abbrechen“ und „Ausstellen“ öffnet die PDF in einem Dialog. Die Vorschau nimmt dieselben Eingaben an und durchläuft dieselben Prüfungen wie die Ausstellung, einschließlich ZUGFeRD und Nummernkreis. SMTP prüft sie nicht, weil der Versand erst im Dialog vor dem Ausstellen gewählt wird. Fehlt eine Pflichtangabe oder schlägt eine Prüfung fehl, erscheint eine deutsche Meldung im Formular und der Dialog bleibt zu. Inhalt, Layout, Briefbogen, Schrift und GiroCode entstehen wie bei der Ausstellung. Anstelle der Rechnungsnummer steht „VORSCHAU“, und jede Seite trägt den Schriftzug „VORSCHAU“. `factur-x.xml` hängt nicht an der Vorschau.

Die Vorschau vergibt keine Nummer, speichert weder Rechnung noch PDF, YAML oder AuditEvent, versendet keine Mail, legt auch im Debugmodus nichts ab und lässt Sitzungen unverändert. Die nächste ausgestellte Rechnung erhält die nächste reguläre Nummer. Schließen der Vorschau führt zum unverändert ausgefüllten Formular zurück. Die Rückfrage vor dem Ausstellen bleibt. Die Vorschau steht nur Administrator und Heilpraktiker offen; der Assistent kann sie nicht erzeugen.

**Download**

Der Link ist öffentlich, ohne Mitarbeiter-Anmeldung, und gilt für genau diese Rechnung. Der Aufruf sendet einen sechsstelligen Code an die Rechnungs-E-Mail, ohne weiteren Schritt. Die Seite nennt die maskierte Adresse und die Gültigkeit und nimmt den Code entgegen. Der Code gilt 15 Minuten. Ein neuer Code in der ersten Minute ersetzt den laufenden nicht; die Seite weist dann darauf hin, dass bereits ein Code gesendet wurde. „Neuen Code anfordern“ steht erst nach dieser Sperrzeit zur Verfügung. Fünf Fehlversuche sperren ihn. Danach ist die PDF herunterladbar, für 30 Minuten in diesem Browser. Im Versand-Debugmodus liegt auch die Code-Mail unter `/_debug/` und geht nicht an die Patientenadresse. Nach dem richtigen Code zeigt die Seite eine stornierte Rechnung als „storniert“. Die Stornorechnung hat einen eigenen Download-Link und ist dort als „Stornorechnung“ gekennzeichnet.

**Zahlung**

Der Zahlungsstatus ist offen oder bezahlt. Eine neue Rechnung ist offen. „Als bezahlt markieren“ setzt den Status auf bezahlt und speichert das Zahlungsdatum als heutigen Tag in Europe/Berlin. „Zahlung zurücksetzen“ setzt den Status wieder auf offen und löscht das Zahlungsdatum. Beides verlangt eine Bestätigung und schreibt ein AuditEvent. Eine bezahlte Rechnung zählt nicht als offen.

**Zahlungserinnerung**

Der Status der Zahlungserinnerung ist offen, gesendet oder erledigt. Eine neue Rechnung ist offen. Der manuelle Versand setzt den Status auf gesendet und verschickt eine Mail, im Debugmodus nur die Ablage. Erledigt schließt nur die Erinnerung, nicht die Zahlung. Eine Erinnerung an eine bezahlte Rechnung oder an eine erledigte Erinnerung wird abgelehnt. Bei einer bezahlten Rechnung zeigen Liste und Detailseite die Erinnerung als „erledigt“, und der Filter nach Erinnerungsstatus folgt dieser Anzeige. Der gespeicherte Stand bleibt unverändert und gilt wieder, wenn die Zahlung zurückgesetzt wird. Die Detailseite zeigt den zuletzt gesendeten Stand und erlaubt, die Rechnung zu senden oder erneut zu senden. Der Download-Link erscheint mit der vollständigen Adresse und lässt sich kopieren.

**Detailseite**

Die Angaben zur Rechnung stehen kompakt in mehreren Spalten, auf schmalen Displays in einer. Der Versandstatus nennt den Zeitpunkt der letzten Rechnungs- oder Storno-Mail oder „Nicht per E-Mail gesendet“. Er folgt aus den AuditEvents; eine im Debugmodus abgelegte Mail zählt als gesendet. Bei einer stornierten Rechnung heißt der eingefrorene Zahlungsstand „Zahlung (bei Storno)“ und die Zahlungserinnerung „— (entfällt)“.

**Stornierung**

„Stornieren“ auf der Detailseite öffnet einen Dialog mit Rückfrage, einem optionalen Grund von höchstens 500 Zeichen und dem Kontrollkästchen „Stornorechnung an den Patienten senden“, das standardmäßig aus ist. Der Dialog nennt die aktuelle E-Mail-Adresse des Patienten. Fehlt eine gültige Adresse, weist er darauf hin und das Kontrollkästchen ist gesperrt. Eine Rechnung lässt sich nur einmal und nur vollständig stornieren. Eine zweite Stornierung, eine Teilstornierung und das Stornieren einer Stornorechnung werden abgelehnt. Auch eine bezahlte Rechnung lässt sich stornieren. Der Dialog weist dann darauf hin, dass eine Rückzahlung außerhalb der Anwendung erfolgt.

Die Stornierung erzeugt eine Stornorechnung mit der nächsten Nummer aus demselben Nummernkreis und dem heutigen Tag in Europe/Berlin als Ausstellungsdatum. Sie übernimmt Titel, Parteien, Kleingewerbe-Kennzeichen und alle Positionen des Originals. Die Menge bleibt, Einzelpreis, Zeilensumme und alle Summen sind negativ. Sie trägt den Hinweis „Storno zu Rechnung {Nummer} vom {Datum}“ und den Grund, falls angegeben. Die PDF folgt dem aktuellen Rechnungslayout, trägt die Aufschrift „Stornorechnung“ und enthält weder GiroCode noch Fälligkeit noch Zahlungsaufforderung. PDF und YAML werden wie bei einer Rechnung archiviert. Das YAML nennt Original und Grund. Ist ZUGFeRD aktiv, hängt `factur-x.xml` mit dem Typ 384 (korrigierte Rechnung), negativen Mengen und Summen, positivem Einzelpreis nach EN 16931 und dem Verweis auf das Original an der PDF.

Das Original, seine PDF und sein YAML bleiben unverändert. Es gilt als „storniert“ und verweist auf die Stornorechnung; die Stornorechnung verweist zurück. Zahlungs- und Erinnerungsstatus des Originals bleiben auf dem Stand vor der Stornierung. An stornierte Rechnungen und an Stornorechnungen gehen keine Zahlungserinnerungen, und Zahlungs- und Erinnerungsstatus lassen sich dort nicht mehr ändern. Eine stornierte Rechnung wird nicht erneut gesendet. Die Stornorechnung lässt sich mit der Storno-Mail erneut senden.

Übernommene Sitzungen werden wieder abrechenbar (Abschnitt 3.2).

Nur mit gesetztem Kontrollkästchen geht die Storno-Mail mit dem Download-Link an die aktuelle E-Mail-Adresse des Patienten, im Debugmodus nur in die Ablage. Sie folgt dem Aufbau der Rechnungsmail. Schlägt der Versand fehl, wird nicht storniert. Ohne Versand braucht die Stornierung weder SMTP noch eine gültige E-Mail. Die Stornierung ist auch bei einem deaktivierten Patienten möglich.

**Liste**

Die Rechnungsliste sucht nach Nummer und Patientenname, filtert nach Zahlungsstatus, Erinnerungsstatus und Zeitraum und zeigt das Fälligkeitsdatum. Überfällige unbezahlte Rechnungen sind hervorgehoben. Die Kachel „Offene Rechnungen“ auf der Übersicht öffnet die Liste mit dem Filter Zahlungsstatus offen. Das Suchfeld trägt die Beschriftung „Suche“. „Filter zurücksetzen“ erscheint, sobald ein Filter aktiv ist, und hebt alle Filter auf. Über der Liste stehen die Trefferzahl und die Summe der Bruttobeträge aller Treffer, auch über mehrere Seiten. Stornierte Rechnungen und Stornorechnungen zählen in der Trefferzahl, aber nicht in der Summe. Zahlungs- und Erinnerungsstatus erscheinen als farbige Kennzeichen mit Text. Stornierte Rechnungen stehen in der Spalte Zahlung als „Storniert“, Stornorechnungen als „Storno“ mit dem Tooltip „Stornorechnung“. Der Filter Zahlung bietet beide Werte an. Die Filter offen und bezahlt sowie die Filter nach Erinnerungsstatus lassen beide aus. Beide werden nicht als überfällig hervorgehoben. Voreingestellt steht die neueste Rechnung zuerst. Sortieren lässt sich auf- und absteigend nach Nummer, Datum und Betrag. „Filter zurücksetzen“ lässt die Sortierung bestehen. Für Adresse und Bedienung gilt Abschnitt 3.16.

Ausstellung, Stornierung, Zahlungswechsel, Erinnerungswechsel sowie die Abrechnung und die Freigabe der übernommenen Sitzung schreiben ein AuditEvent.

### 3.5 Patientenportal

Eigener Login-Bereich, getrennt von den Mitarbeiterkonten. Die Sitzung folgt der konfigurierten Gültigkeit. Das Portal nutzt das Cookie `hp.portal.sid`, die Mitarbeiterverwaltung `hp.sid`. An- und Abmelden im einen Bereich beendet die Sitzung des anderen nicht. Ein Portal-Cookie öffnet keine Mitarbeiter-Schnittstelle. Ein Mitarbeiter-Cookie öffnet keine Portal-Schnittstelle.

Oben auf allen Portalseiten stehen Logo und Praxisname. Ohne Logo bleibt der Praxisname. Unten stehen Praxisname, Anschrift, Telefon und E-Mail, soweit gepflegt, dazu Impressum und Datenschutz mit denselben Angaben. Einladung und Anmeldung stehen als Karte in der Seitenmitte. Name, Logo und diese Praxisangaben sind ohne Sitzung lesbar. Die Anmeldeseite zeigt sie auch unmittelbar nach dem Abmelden, ohne auf einen erneuten Aufruf zu warten.

**Konto**

Höchstens ein Portal-Konto je Patient. Patienten haben kein Passwort. Die Anmeldung erfolgt ausschließlich über einen Einmalcode per E-Mail. Dieselbe Adresse ist höchstens das Login eines Portal-Kontos. Ändert ein Mitarbeiter die E-Mail eines Patienten mit Konto auf eine schon vergebene Portal-Adresse, wird die Änderung abgelehnt. Ein inaktiver Patient kann sich nicht anmelden und erhält keine Einladung.

**Einladung**

Ein angemeldeter Mitarbeiter sendet die Einladung von der Patientenseite. Ohne gültige E-Mail gibt es keine Einladung und keine Mail. Die Mail enthält einen einmaligen Link zur Bestätigung der E-Mail-Adresse. Der Link gilt sieben Tage und nur einmal. Der Patient bestätigt die Adresse. Es wird kein Passwort gesetzt. Danach meldet er sich mit einem Einmalcode an. Nach der Bestätigung heißt die Überschrift „E-Mail-Adresse bestätigt“. Die Anmeldung übernimmt die bestätigte Adresse, ohne sie in die URL zu schreiben. Ein ungültiger oder schon benutzter Link bietet „Mit E-Mail-Adresse anmelden“ und den Hinweis, dass Links nur einmal gelten.

Die Patientenseite zeigt den Stand des Portal-Kontos. Nach dem Versand stehen Empfängeradresse, Zeitpunkt und Ablauf des Links. Die Schaltfläche heißt dann „Einladung erneut senden“, ist zweitrangig und verlangt eine Rückfrage. Ein Anamnese-Link ist ein einmaliger Zugang zum Ausfüllen und richtet kein Portal-Konto ein.

Eine erneute Einladung vor der Bestätigung ersetzt den bisherigen Link. Ist die Adresse schon bestätigt, ändert eine neue Einladung nichts und geht nicht hinaus.

Schlägt der Versand fehl, bleibt der bisherige Stand. Es entsteht kein neues Konto und kein neuer Link. Ist der Versand-Debugmodus an, schreibt die Anwendung die Mail nach `/_debug/` und behandelt sie als zugestellt. Die Einladung schreibt ein AuditEvent mit dem Mitarbeiter als Akteur. Die Bestätigung schreibt ein AuditEvent mit dem Namen des Patienten.

**Anmeldung**

Der Patient gibt seine E-Mail-Adresse ein. Die Antwort ist immer dieselbe und nennt nicht, ob ein Konto existiert. Im Code-Schritt steht die eingegebene Adresse mit der Möglichkeit, sie zu ändern, und der Hinweis, auch im Spam-Ordner nachzusehen. Nur ein bestätigtes Konto eines aktiven Patienten erhält eine Mail. Die Mail enthält einen sechsstelligen Code. Der Code gilt zehn Minuten und nur einmal. Gespeichert wird nur der Hash. Ein neuer Code macht ältere unbenutzte Codes desselben Kontos ungültig.

Fünf falsche Eingaben sperren den laufenden Code. Ein falscher, abgelaufener, gesperrter oder schon benutzter Code wird abgelehnt. Es entsteht keine Sitzung. Nach dem richtigen Code entsteht eine serverseitige Sitzung über das HttpOnly-Cookie, getrennt von den Mitarbeiterkonten. Der Code ist danach verbraucht. Die Antwort bei einem Fehlversuch ist immer dieselbe.

Ein neuer Code in der ersten Minute ersetzt den laufenden nicht. Die Seite weist dann darauf hin, dass bereits ein Code gesendet wurde oder dass die Sperrzeit noch läuft. „Code erneut senden“ steht erst nach dieser Sperrzeit zur Verfügung. Höchstens fünf Codes gehen in 15 Minuten an dasselbe Konto. Die Fehlversuche gelten für 15 Minuten über alle Codes desselben Kontos; ein neuer Code setzt sie nicht zurück. Nach fünf Fehlversuchen in diesem Fenster bleibt die Anmeldung gesperrt, bis das Fenster endet. Die Anforderung eines neuen Codes antwortet dann mit derselben Meldung wie bei der Anforderungsgrenze. Die Hinweise zur Sperrzeit und zur Anforderungsgrenze nennen nicht, ob ein Konto existiert. Eine erfolgreiche Anmeldung setzt die Fehlversuche zurück.

Im Versand-Debugmodus liegt die Code-Mail unter `/_debug/` und geht nicht an die Patientenadresse. Die Antwort an den Patienten bleibt dieselbe.

Ein Passwort-Reset für Patienten gibt es nicht. Die Mitarbeiter-Anmeldung mit Passwort bleibt. Hat der Mitarbeiter OTP aktiviert, folgt nach dem Passwort der zweite Faktor aus Abschnitt 3.13.

**Anamnese-Link**

Der einmalige Link aus der Zuweisung (Abschnitt 3.2) bleibt. Er meldet genau diesen Patienten an, ohne Passwort.

**Sicht**

Das Portal zeigt nur Daten dieses Patienten.

- Termine: Titel, Beginn, Ende und Ort, mit Wochentag. Kommende Termine stehen zuerst, der nächste ist hervorgehoben. Vergangene Termine stehen darunter eingeklappt, der neueste zuerst. Interne Notizen, Aufgaben und Kalenderdaten erscheinen nicht. Extern gelöschte und abgesagte Termine erscheinen nicht. Kein Anlegen und kein Ändern. Ohne jeden Termin steht genau eine Leermeldung.
- Rechnungen: Nummer, Ausstellungsdatum, Titel und Bruttobetrag. Eine stornierte Rechnung ist als „Storniert“ gekennzeichnet und trägt den Hinweis „Diese Rechnung wurde durch RE-… storniert. Es ist keine Zahlung nötig.“ Die Stornorechnung steht mit der Kennzeichnung „Stornorechnung“ und dem Hinweis „Storno zu RE-…“ ebenfalls in der Liste. Rechnung und Storno verweisen aufeinander. Die PDF lässt sich herunterladen, ohne den Code aus Abschnitt 3.4. Das Original-PDF bleibt unverändert; der Hinweis zur Stornierung steht in der Liste und am Download. Jeder Download-Button hat einen eigenen zugänglichen Namen mit der Rechnungsnummer. Eine fremde oder unbekannte Rechnung wird abgelehnt. Der öffentliche Download mit Code bleibt bestehen.
- Dokumente: nur freigegebene, auch Rezepte. Die Liste zeigt, wo möglich, eine Vorschau: das Bild, die erste PDF-Seite oder den Anfang von Text und Markdown. PDF, Text und Markdown lassen sich im Browser anzeigen, PNG und JPEG als Bild. Die Datei lässt sich weiter herunterladen. Ein nicht freigegebenes oder fremdes Dokument wird abgelehnt.
- Anamnesen: wie in Abschnitt 3.2.

Stammdaten, Sitzungsnotizen, Therapiepläne und Rechnungen lassen sich im Portal nicht ändern. Einwilligungen erfasst die Praxis. Das Portal zeigt sie in dieser Fassung nicht. Online-Terminbuchung gibt es nicht.

Die Seiten sind auf schmalen Displays in einer Spalte bedienbar. Navigation, Listen und Schaltflächen bleiben ohne seitliches Verschieben erreichbar. Bei etwa 390 Pixeln Breite steht die Bereichsnavigation in zwei Spalten, ohne dass ein einzelner Punkt allein in eine neue Zeile rutscht.

**Dokumente am Patienten**

Ein Dokument gehört zu genau einem Patienten. Pflicht sind ein Titel von 1 bis 200 Zeichen und eine Datei. Erlaubt sind PDF, PNG, JPEG, Text (`.txt`) und Markdown (`.md` oder `.markdown`), höchstens 15 MiB. Text und Markdown müssen gültiges UTF-8 ohne Nullbytes sein. Der Upload erfolgt über eine Drop-Fläche, per Ablegen und per Auswahl. Fehlt der Titel, gilt der Dateiname ohne Endung. Nach der Dateiauswahl bleibt der Titel änderbar, gespeichert wird erst mit „Hochladen“. Der Titel eines gespeicherten Dokuments lässt sich in der Detailansicht nach „Bearbeiten“ ändern und wird mit „Speichern“ übernommen. Eine ungültige Datei wird mit einer verständlichen Meldung abgelehnt. Der Schalter „Im Portal freigeben“ ist zunächst aus und steht schon im Formular zum Hochladen, zum Erzeugen aus einer Vorlage und zum Erstellen eines Rezepts. Anlegen, Titel, der Schalter und das Entfernen schreiben ein AuditEvent. Jeder angemeldete Mitarbeiter darf Dokumente anlegen, freigeben, anzeigen, herunterladen und entfernen. Die Liste ist eine Tabelle mit Titel, Art, Datum, Vorlage, dem Freigabestatus und dem Schalter „Im Portal“ sowie Herunterladen und Löschen. Der Titel öffnet die Detailansicht. Dort stehen „Herunterladen“, „Bearbeiten“ und unten „Löschen“ mit Bestätigung. Dasselbe gilt für Rezepte. Nach dem Erzeugen eines Dokuments oder Rezepts ist das Formular leer. PDF erscheint eingebettet, ohne Seitenleiste und auf die Breite skaliert, soweit der Browser das unterstützt. Der Browser zeigt dabei den Dokumenttitel als Dateinamen. Text als lesbarer Text, Markdown gerendert wie eine Sitzungsnotiz, PNG und JPEG als Bild. HTML in Text oder Markdown wird nicht ausgeführt. Deaktivieren des Patienten lässt die Dokumente bestehen. Eine Datei kann hochgeladen oder aus einer Vorlage erzeugt werden. Erzeugte Dokumente und Rezepte folgen Abschnitt 3.9 und denselben Regeln für Freigabe, Anzeige, Download und Entfernen.

### 3.6 Rollen

Drei Rollen. Dieselbe Regel gilt in der Oberfläche und in der Schnittstelle. Fehlt das Recht, antwortet die Schnittstelle mit 403. Die Oberfläche blendet die Aktion aus. Eine Administration-Adresse ohne das Recht führt auf die Übersicht. Die Seite Datenschutz unter Administration bleibt für jeden angemeldeten Mitarbeiter erreichbar; die bisherigen Rechte der Seite gelten weiter.

**Administrator** darf alles. Dazu gehören die fachliche Arbeit, die Rechnungsausstellung, die Benutzerverwaltung, die Administration, die Löschvormerkung, der Löschlauf und die Datenschutz-Einstellungen.

**Heilpraktiker** hat die vollen fachlichen Rechte: Patienten, Sitzungen, Termine, Anamnesen, Therapiepläne, Dokumente, Rezepte, Rechnungen einschließlich Ausstellung und Zahlungserinnerung, Einwilligungen einschließlich Löschen, das Audit der Akte, die Statistiken, die Löschvormerkung und den Löschlauf. Er öffnet unter Administration nur Datenschutz. Keine weitere Administration: keine Benutzer, keine Vorlagen, kein SMTP, kein Kalenderzugang, keine Rechnungseinstellungen, kein Briefpapier, kein Versand-Debugmodus, keine Aufbewahrungsfrist und keine Wochenkapazität.

**Assistent** arbeitet an Patienten, Sitzungen, Terminen, Anamnesen, Therapieplänen, Dokumenten und Rezepten. Er sieht Rechnungen, Einwilligungen, das Audit und die Statistiken. Er stellt keine Rechnung aus und setzt keine Zahlungserinnerung. Er löscht keine Einwilligung. Er verwaltet keine Benutzer, öffnet unter Administration nur Datenschutz zum Lesen von Protokoll und Auftragsverarbeitung, merkt keine Löschung vor und startet keinen Löschlauf.

Jeder Mitarbeiter, unabhängig von der Rolle, verwaltet OTP für das eigene Konto im Profil.

### 3.7 DSGVO

**Einwilligungen**

Eine Einwilligung gehört zu genau einem Patienten. Pflicht sind ein Betreff von 1 bis 200 Zeichen, eine Version von 1 bis 40 Zeichen und die Entscheidung erteilt oder widerrufen. Den Zeitpunkt setzt die Anwendung beim Speichern. Der Akteur ist der Anzeigename der Sitzung. Eine neue Erfassung hängt sich an und überschreibt keine frühere. Die Liste auf der Detailseite zeigt die neueste zuerst und steht über dem Formular „Einwilligung erfassen“. Das Erfassen schreibt ein AuditEvent. Jeder angemeldete Mitarbeiter darf Einwilligungen erfassen und sehen. Administrator und Heilpraktiker löschen eine erfasste Einwilligung nach einer Bestätigung. Das Löschen entfernt den Eintrag und schreibt ein AuditEvent mit dem Stand davor. Der Assistent wird abgelehnt. Die Oberfläche blendet das Löschen für ihn aus. Für einen zur Löschung vorgemerkten Patienten wird eine neue Einwilligung und das Löschen einer Einwilligung abgelehnt.

**Audit**

Jede Änderung an den Stammdaten schreibt ein AuditEvent mit Akteur, Zeitpunkt und dem Stand davor und danach. Das Öffnen der Patientenakte schreibt ein AuditEvent der Art Zugriff, mit Akteur und Zeitpunkt und ohne Feldwerte. Die Detailseite zeigt Änderungen und Zugriffe, neueste zuerst. Ein Zugriff erscheint als „Akte geöffnet“. Zugriffe stehen hinter dem Filter „Zugriffe anzeigen“. Eine Seite zeigt 20 Einträge, gruppiert nach dem Kalendertag in Europe/Berlin. Filter und Seite stehen in der Adresse. Die endgültige Löschung entfernt diese Einträge, weil sie personenbezogene Inhalte tragen können. Das Löschprotokoll bleibt.

**Löschkonzept**

Deaktivieren bleibt wie in Abschnitt 3.1. Zusätzlich kann eine Löschung vorgemerkt werden. Die Vormerkung setzt den Patienten inaktiv und speichert den Zeitpunkt, den Akteur und das Fristende. Das Fristende ist der heutige Tag in Europe/Berlin plus die Aufbewahrung in ganzen Tagen. Die Voreinstellung sind 3650 Tage. Der Administrator stellt 1 bis 36500 Tage ein. Am Feld steht die gerundete Entsprechung in Jahren (365 Tage je Jahr, eine Nachkommastelle, etwa „3650 Tage ≈ 10 Jahre“) und ein Satz dazu, wofür die Frist gilt. Die Wochenkapazität für die Auslastung liegt unter Termineinstellungen, nicht auf der Datenschutzseite. Administrator und Heilpraktiker merken vor. Eine zweite Vormerkung wird abgelehnt. Der Assistent wird abgelehnt. „Löschung vormerken“ steht in einem abgesetzten Bereich am Ende des Tabs „Einwilligungen und Patientenportal“. Der Hinweis auf eine vorgemerkte Löschung mit dem Widerruf steht über den Tabs.

Solange die Löschung vorgemerkt ist, bleiben die Daten lesbar. Stammdaten und der Aktiv-Schalter sind gesperrt. Neue Sitzungen, Termine, Anamnesen, Therapiepläne, Dokumente, Rezepte, Rechnungen und Einwilligungen werden abgelehnt. Das Löschen einer Einwilligung wird ebenfalls abgelehnt. Der Widerruf hebt nur die Vormerkung auf. Der Patient bleibt inaktiv. Vormerkung und Widerruf schreiben ein AuditEvent.

Der Löschlauf entfernt jeden vorgemerkten Patienten, dessen Fristende am heutigen Tag in Europe/Berlin oder davor liegt. Administrator und Heilpraktiker starten ihn. Der Assistent wird abgelehnt. Entfernt werden Stammdaten, Sitzungen, Termine, Anamnesen, Therapiepläne, Dokumente samt Dateien, das Portal-Konto, Einwilligungen, Rechnungen samt PDF und YAML und die AuditEvents dieser Daten. Das Löschprotokoll bleibt: die frühere Patienten-Id, der Zeitpunkt der Vormerkung, das Fristende, der Zeitpunkt der Löschung, der Akteur des Laufs, wer vorgemerkt hat, und die Anzahlen der entfernten Bereiche. Name, Anschrift und E-Mail stehen nicht im Protokoll. Liegt das Fristende nach heute, bleibt der Patient. Ein zweiter Lauf legt für denselben Patienten kein weiteres Protokoll an.

Die Protokolle sieht jeder angemeldete Mitarbeiter unter Administration, Datenschutz. Die bisherige Adresse `/datenschutz` leitet dorthin weiter.

**Auftragsverarbeitung**

Der Administrator führt die Verarbeiter. Pflicht sind ein Name von 1 bis 200 Zeichen, ein Zweck von 1 bis 500 Zeichen und ein Vertragsdatum. Die Notiz ist optional und hat höchstens 2000 Zeichen. Anlegen, Ändern und Entfernen schreiben ein AuditEvent. Die Liste sieht jeder angemeldete Mitarbeiter.

### 3.8 Debug-Modus

Wie in OIM: Versand-Debugmodus fängt Mails ab und schreibt nach `/_debug/`. Abgelegt werden der Textteil und der HTML-Teil. Zusätzlich Test-Patienten und Test-Logins möglich.

Die Seite Versand-Debugmodus erklärt, dass abgefangene Mails die Empfänger nicht erreichen, als Text- und HTML-Datei unter `/_debug/` auf dem Server liegen und in der Anwendung als versendet gelten. Sie nennt die Ausnahmen, die weiter über SMTP zugestellt werden: Passwort zurücksetzen und die SMTP-Testmail. Die SMTP-Seite nennt bei „Testmail senden“ die Zieladresse und weist darauf hin, dass der gespeicherte Stand getestet wird. Ziel ist die gespeicherte Absenderadresse, ohne sie der gespeicherte Benutzer.

Jede ausgehende Mail nutzt dieselbe HTML-Vorlage: Kopf mit Praxis-Logo als eingebettetes PNG, sonst dem Praxisnamen, einspaltiger Inhalt, Schaltfläche für die Hauptaktion, Codes groß mit Gültigkeit, bei Rechnung und Zahlungserinnerung eine kurze Übersicht, Fuß mit Gruß und den gepflegten Praxisdaten. Der Textteil bleibt vollständig. Ohne Logo bleibt die Mail lesbar.

### 3.9 Vorlagen und Rezepte

Vier Arten: Brief, Attest, Einverständnis und Rezept.

Eine Vorlage gehört zu genau einer Art. Die Art wird beim Anlegen festgelegt und lässt sich danach nicht wechseln. Der Name hat 1 bis 200 Zeichen und ist innerhalb der Art eindeutig, ohne Groß- und Kleinschreibung. Der Text hat 1 bis 20 000 Zeichen. Zeilenumbrüche bleiben erhalten.

Platzhalter im Text:

- `{{patient.name}}`, `{{patient.anrede}}`, `{{patient.adresse}}`, `{{patient.geburtsdatum}}`, `{{patient.email}}`, `{{patient.telefon}}`
- `{{praxis.name}}`, `{{praxis.adresse}}`
- `{{datum}}` der heutige Tag in Europe/Berlin
- `{{text}}` der beim Erzeugen eingegebene Zusatztext

`{{patient.adresse}}` ist Straße und Hausnummer, dann PLZ und Ort. `{{praxis.adresse}}` ist Straße, PLZ und Ort. Das Geburtsdatum und `{{datum}}` stehen als TT.MM.JJJJ. Ein leeres Feld wird zur leeren Zeichenkette. Ein unbekannter Platzhalter bleibt stehen. Leerzeichen innerhalb der Klammern sind erlaubt. Die früheren englischen Namen `{{patient.salutation}}`, `{{patient.address}}`, `{{patient.birthDate}}`, `{{patient.phone}}`, `{{practice.name}}`, `{{practice.address}}` und `{{date}}` werden beim Speichern der Vorlagen auf die deutschen Namen umgeschrieben und beim Erzeugen sowie in der Vorschau weiter aufgelöst. Die Variablen des Rechnungsnummernkreises bleiben unverändert. Bereits erzeugte Dokumente und ihre PDF bleiben unverändert.

Aktiv oder inaktiv. Eine neue Vorlage ist aktiv. Der Schieberegler speichert sofort. Hartes Löschen gibt es nicht. Deaktivieren nimmt die Vorlage aus der Auswahl für neue Dokumente. Bestehende Dokumente bleiben.

Nur die Rolle Administrator pflegt die Vorlagen, unter Administration. Anlegen, Ändern und der Aktiv-Schalter schreiben ein AuditEvent mit Akteur, Zeitpunkt und dem Stand davor und danach. Eine unveränderte Speicherung schreibt keins.

**Editor für Vorlagen, Zusatztext und Rezepttext**

Der Text aller vier Vorlagenarten, der Zusatztext beim Erzeugen und der Rezepttext mit und ohne Vorlage werden im selben Editor bearbeitet wie Sitzungsnotizen (Abschnitt 3.2) und als Markdown gespeichert. Einfache Zeilenumbrüche innerhalb eines Absatzes bleiben erhalten. Die Grenze von 20 000 Zeichen schließt die Markdown-Syntax ein. Längere Eingaben werden nicht abgeschnitten, sondern mit einer Meldung abgelehnt. Eingaben im Editor gelten als ungespeicherte Änderungen. E-Mail-Vorlagen, Terminnotizen und hochgeladene Dateien bleiben unberührt.

- Die erlaubten Formate stehen in `/config/config.yaml` unter `editor.vorlagen`. Fehlt der Eintrag, gelten alle fünf Formate.
- Platzhalter bleiben im Editor unverändert. Das Menü „Platzhalter“ in der Werkzeugleiste fügt einen Platzhalter an der Schreibmarke ein. Es steht im Vorlagenformular und im Rezepttext ohne Vorlage zur Verfügung, dort ohne `{{text}}`. Im Zusatztext werden Platzhalter wie bisher nicht ersetzt; dort gibt es kein Menü.
- Eingesetzte Werte für Patient, Praxis und Datum sind reiner Text und erzeugen keine Formatierung. Sie übernehmen die Formatierung, in der der Platzhalter steht. Der Zusatztext behält seine eigene Formatierung.
- Besteht der Zusatztext aus einem einzelnen Absatz, fließt er an der Stelle von `{{text}}` ein. Mehrere Absätze, Überschriften und Listen stehen als eigene Blöcke zwischen dem Text davor und danach. In Überschriften, Links und innerhalb fetter oder kursiver Stellen fließt der Zusatztext als Text mit seiner Auszeichnung ein.
- Textvorschau, PDF-Vorschau und PDF zeigen Überschriften, Listen, fett und kursiv. Links erscheinen als Text. Zitate, Code und HTML erscheinen als Text. Der Text bleibt vollständig, läuft über beliebig viele Seiten und hält die Abstände aus Abschnitt 3.14 ein. Überschriften sind nicht größer als der Titel.
- Je Vorlage wird gespeichert, ob der Text Markdown ist. Vorlagen aus der Zeit vor dieser Fassung bleiben reiner Text. Der Editor zeigt sie mit maskierten Zeichen, sodass Zeilenumbrüche und Zeichen wie „*“ oder „#“ erhalten bleiben. Bleibt der Text beim Speichern unverändert, bleibt die Vorlage reiner Text, auch wenn die maskierte Fassung länger als 20 000 Zeichen ist. Erst eine Änderung des Textes macht sie zu Markdown.
- Ein Dokument aus einer solchen Vorlage entsteht ohne Zusatztext wie bisher. Mit Zusatztext wird der Vorlagentext maskiert übernommen. Je Dokument wird gespeichert, ob der ersetzte Text Markdown ist. Bereits erzeugte Dokumente und ihre PDF bleiben unverändert.

**Dokument aus einer Vorlage**

Jeder angemeldete Mitarbeiter erzeugt aus einer aktiven Vorlage ein Dokument für einen Patienten. Eine inaktive Vorlage wird abgelehnt, auch über die Schnittstelle.

Der Titel hat 1 bis 200 Zeichen. Fehlt er, gilt der Name der Vorlage. Der Zusatztext ist optional und hat höchstens 20 000 Zeichen. Er ersetzt `{{text}}`. Enthält die Vorlage diesen Platzhalter nicht und ist der Zusatztext nicht leer, hängt die Anwendung ihn als eigenen Absatz an. Die Oberfläche erklärt das mit „Enthält die Vorlage keinen Platzhalter für den Zusatztext, wird er am Ende angefügt.“

Die Textvorschau vor dem Erzeugen zeigt den Text mit den Daten des Patienten, dem Zusatztext und der Formatierung. Fehlen Briefpapier der Art und gepflegte Praxisdaten, weist die Oberfläche darauf hin. Der Startwert „Praxis“ gilt dabei als nicht gepflegt. Beim Erzeugen liest die Anwendung den aktuellen Text der Vorlage, ersetzt die Platzhalter und speichert den ersetzten Text, den Namen der Vorlage, die Art und eine PDF. Die PDF trägt das Briefpapier der Art aus Abschnitt 3.14, sonst den Briefbogen aus den Praxisdaten, im gespeicherten Format der Art, die dort eingeschalteten Bausteine (Adressfeld oder Patientenblock, Datum, Art, Seitenzahl), den Titel und den ersetzten Text. Der Text verwendet dieselbe Schriftfamilie wie die Rechnung. Sie liegt als Dokument am Patienten. Die Freigabe ist zunächst aus.

Eine spätere Änderung der Vorlage ändert bestehende Dokumente nicht. PDF und gespeicherter Text bleiben. Ein neu erzeugtes Dokument verwendet den neuen Text.

Deaktivieren des Patienten lässt die Dokumente bestehen. Neue Dokumente sind weiter möglich. Das Erzeugen schreibt ein AuditEvent.

**Rezept**

Ein Rezept ist ein Dokument der Art Rezept. Es entsteht aus einer aktiven Rezeptvorlage oder ohne Vorlage aus Titel und Text. Ohne Vorlage ist der Text Pflicht, hat 1 bis 20 000 Zeichen und ist der Inhalt. Platzhalter außer `{{text}}` werden auch dann ersetzt. Mit Vorlage ist der Text der Zusatztext und darf leer sein. Die PDF und die Zuordnung folgen den Regeln oben, einschließlich Briefpapier und Format der Art Rezept. Gibt es keine aktive Rezeptvorlage, erklärt ein Hinweis am Formular, dass sich das Rezept ohne Vorlage erstellen lässt. Der Administrator erhält dort einen Link zur Vorlagenverwaltung. Das Rezept steht in der Patientenakte. Ist es freigegeben, erscheint es im Portal unter den Dokumenten und lässt sich herunterladen. Ein nicht freigegebenes Rezept erscheint dort nicht.

**PDF-Vorschau**

„Vorschau“ bei den Aktionen neben „Abbrechen“ und „Anlegen“ öffnet die PDF in einem Dialog. Sie gilt für Dokumente aus einer Vorlage und für Rezepte mit und ohne Vorlage. Eingaben, Prüfungen, Platzhalter, Formatierung, Briefpapier, Format, Abstände, Bausteine und Schrift sind dieselben wie beim Erzeugen. Jede Seite trägt den Schriftzug „VORSCHAU“. Fehlt eine Pflichtangabe oder schlägt eine Prüfung fehl, erscheint eine deutsche Meldung im Formular und der Dialog bleibt zu. Die Vorschau speichert weder Dokument noch Datei noch AuditEvent. Schließen führt zum unverändert ausgefüllten Formular zurück. Wie das Erzeugen steht sie jedem angemeldeten Mitarbeiter offen.

**E-Mail-Vorlagen**

Unter Administration → Vorlagen gibt es je ausgehender Mail-Art genau eine Vorlage: Rechnung, Stornorechnung, Zahlungserinnerung, Code für den Rechnungsdownload, Terminerinnerung, Anamnese-Zuweisung, Portal-Einladung, Portal-Anmeldecode, Mitarbeiter-Anmeldecode, Passwort zurücksetzen und SMTP-Testmail. Weitere Vorlagen lassen sich nicht anlegen. Nur die Rolle Administrator pflegt sie.

Änderbar sind der Betreff (eine Zeile, 1 bis 200 Zeichen) und der Text (1 bis 5000 Zeichen). Hat die Mail einen festen Baustein, gibt es zusätzlich einen optionalen Text danach mit höchstens 5000 Zeichen. Bei Rechnungen, Stornorechnungen und Zahlungserinnerungen steht er zwischen Übersicht und Schaltfläche, sonst nach dem Code oder der Schaltfläche. Alles ist reiner Text. Eine Leerzeile trennt Absätze, Zeilenumbrüche bleiben erhalten. HTML wird nicht ausgewertet, sondern maskiert.

Das Layout aus Abschnitt 3.8 bleibt fest. Code samt Gültigkeit, Link, Schaltfläche und Rechnungsübersicht setzt immer das Layout ein. Sie sind keine Platzhalter und können deshalb nicht fehlen. Pflichtplatzhalter gibt es nicht. Die Debug-Kennzeichnung im Betreff und am Anfang der Mail bleibt unverändert.

Platzhalter je Mail-Art:

- alle: `{{praxis.name}}`, `{{praxis.adresse}}`
- zusätzlich `{{patient.name}}` bei Rechnung, Stornorechnung, Zahlungserinnerung, Terminerinnerung, Anamnese-Zuweisung und Portal-Einladung
- Rechnung, Stornorechnung, Zahlungserinnerung: `{{rechnung.nummer}}`, `{{rechnung.datum}}`, `{{rechnung.betrag}}`
- Rechnung und Zahlungserinnerung: `{{rechnung.faellig}}`; Rechnung und Stornorechnung: `{{rechnung.titel}}`
- Stornorechnung: `{{storno.ursprungsnummer}}`, `{{storno.ursprungsdatum}}`
- Terminerinnerung: `{{termin.titel}}`, `{{termin.beginn}}`, `{{termin.ort}}`
- Anamnese-Zuweisung: `{{anamnese.name}}`

Leerzeichen innerhalb der Klammern sind erlaubt. Ein unbekannter oder unvollständiger Platzhalter verhindert das Speichern. Ein leerer Wert wird zur leeren Zeichenkette. Eine Zeile mit `{{termin.ort}}` entfällt, wenn der Termin keinen Ort hat.

Ohne eigene Vorlage gelten unverändert die bisherigen Standardtexte. Entspricht der gespeicherte Inhalt dem Standard, gilt das als keine eigene Vorlage. Bei einer eigenen Vorlage enthalten Text- und HTML-Teil denselben Inhalt in derselben Reihenfolge. „Auf Standard zurücksetzen“ entfernt die eigene Vorlage nach einer Rückfrage. „Vorschau“ zeigt den aktuellen Entwurf mit Beispieldaten und den gepflegten Praxisdaten, ohne zu speichern oder zu versenden. Lässt sich eine eigene Vorlage beim Versand nicht laden oder anwenden, geht der Standardtext hinaus. Eine Änderung gilt für künftige Mails; bereits versendete oder abgelegte Mails bleiben unberührt. Speichern und Zurücksetzen schreiben ein AuditEvent.

Rechnungspositionsvorlagen, die GebüH-Automatik und die Lagerverwaltung gehören nicht zu dieser Fassung.

### 3.10 Statistiken

**Heute in der Praxis**

Über den Kennzahlen zeigt die Übersicht jedem angemeldeten Mitarbeiter den Tagesbereich „Heute in der Praxis“. Im Kopf der Seite stehen die Schnellaktionen „Termin anlegen“, „Patient anlegen“ und „Rechnung erstellen“, letztere nur für Rollen, die Rechnungen ausstellen dürfen.

- Heutige Termine: bestätigte und extern geänderte Termine, deren Beginn auf den heutigen Tag in Europe/Berlin fällt, aufsteigend mit Uhrzeit, Patient und Titel. Es gilt wie im Kalender die letzte bestätigte Zeit. Der Patient führt in die Akte, Uhrzeit und Titel führen zum Termin. Abgesagte und extern gelöschte Termine sowie externe Kalendereinträge erscheinen nicht. Ohne Termine steht ein Hinweis mit einem Link zum Kalender.
- Offene Punkte: die Anzahl nicht abgerechneter Sitzungen mit Link auf die entsprechend gefilterte Sitzungsübersicht, die Anzahl offener Kalenderkonflikte mit Link auf `/aufgaben` und die Anzahl offener Rechnungen mit Link auf die gefilterte Rechnungsliste. Die Anzahlen entsprechen den Treffern dieser Listen.

**Kennzahlen**

Die Übersicht zeigt jedem angemeldeten Mitarbeiter die Kennzahlen und drei Grafiken. Der Filter ist das Kalenderjahr. Voreinstellung ist das heutige Jahr in Europe/Berlin. Ein ungültiges Jahr wird abgelehnt.

- Umsatz des gewählten Jahres und Umsatz gesamt. Beides ist die Summe der Bruttobeträge ausgestellter Rechnungen. Das Jahr ist das Rechnungsdatum. Der Gesamtumsatz hängt nicht am Filter. Stornierte Rechnungen und Stornorechnungen zählen nicht mit, auch nicht im Umsatz je Monat. Die Stornorechnung wird nicht zusätzlich abgezogen.
- Offene Rechnungen: Anzahl und Bruttosumme aller Rechnungen mit Zahlungsstatus offen, ohne stornierte Rechnungen und Stornorechnungen. Dasselbe gilt für die Zahl offener Rechnungen am Patienten. Beides ist der aktuelle Stand und hängt nicht am Jahr. Die Kachel öffnet die gefilterte Rechnungsliste.
- Auslastung des gewählten Jahres in Prozent mit einer Nachkommastelle. Gebuchte Minuten geteilt durch die Kapazität. Ein Termin zählt mit der Dauer von Beginn bis Ende. Die Dauer zählt im Monat des Beginns. Extern gelöschte und abgesagte Termine zählen nicht. Bei einem extern geänderten Termin zählt die vorgeschlagene Zeit, sonst die bestätigte. Die Kapazität ist die Wochenkapazität in Minuten mal die Tage des Zeitraums, geteilt durch 7. Die Voreinstellung sind 2400 Minuten je Woche. Der Administrator stellt 60 bis 10080 Minuten ein. Ohne gebuchte Minuten ist die Auslastung 0.
- Häufige Behandlungen: die Titel der Termine im gewählten Jahr, ohne Groß- und Kleinschreibung zusammengefasst, die acht häufigsten. Bei gleicher Anzahl entscheidet der Titel. Extern gelöschte und abgesagte Termine zählen nicht. Ein leerer Titel zählt nicht.

Die Grafiken zeigen den Umsatz je Monat, die Auslastung je Monat und die häufigen Behandlungen des gewählten Jahres. Ein Monat ohne Daten steht bei 0. Die Monatsauslastung rechnet mit den Tagen dieses Monats. Die Grafiken wechseln mit dem Jahr. Die Monatsgrafiken zeigen den Wert direkt am Monat und den vollständigen Wert im Tooltip. Eine Skala am linken Rand und dezente waagerechte Hilfslinien geben Orientierung.

### 3.11 Logo, App-Icon, Anwendungsname und Farben

Die Administration pflegt das Erscheinungsbild. Nur die Rolle Administrator ändert es. Die Oberfläche blendet den Bereich sonst aus, die Schnittstelle antwortet mit 403.

Anwendungsname, Praxis-Logo und App-Icon stehen zusammen in einem Bereich über den Farben. Der Name wird mit „Speichern“ übernommen. Logo und App-Icon sind je eine Zeile mit Vorschaubild, kurzem Hinweis zu Format, Größe und Verwendung sowie „Ersetzen“ und dem Mülleimer zum Löschen. Ohne eigenes Bild zeigt die Zeile einen Platzhalter und „Hochladen“. Eine Datei lässt sich auch auf die Zeile ziehen.

**Farben**

Unter Erscheinungsbild stellt der Administrator die Farben für Hintergrund, Flächen, Text, Buttons und Akzent, Linien, Statistikbalken sowie Praxistermine und externe Kalendertermine ein. Die Standardwerte sind die bisherigen Farben. Praxistermine bleiben `#efe4d4`, externe Kalendertermine sind `#d6e4f0`. Nur gültige Hex-Farben `#RRGGBB` werden gespeichert. Die Oberfläche weist auf schwachen Kontrast von Text auf Hintergrund und von heller Schrift auf der Buttonfarbe hin. „Auf Standard zurücksetzen“ stellt nach einer Bestätigung die Standardfarben wieder her. Die Farben sind ohne Sitzung lesbar, damit Anmeldung und Portal sie verwenden. Speichern schreibt ein AuditEvent. Kalenderfarben gehören zu derselben Farbverwaltung.

Zusätzlich stellt der Administrator die Farben für Löschaktionen (Standard `#8d3b32`), Eingabefelder (Standard `#ffffff`) und sekundäre Buttons (Standard `#ebe3d7`) ein. Alle Lösch- und Entfernen-Aktionen nutzen die Farbe für Löschaktionen, auch der Bestätigen-Button im zugehörigen Dialog. Icon-Aktionen bleiben Symbole in dieser Farbe. Dieselbe Farbe gilt für „Löschung vormerken“, „Löschlauf starten“, „Stornieren“, „Termin absagen“ und „Absagen“, „Zurücksetzen“, „Verwerfen“ und „Für alle Dokumentarten übernehmen“. Aus ihr leitet die Oberfläche auch die Farben für Fehlermeldungen, Fehlerkennzeichen, Kalenderkonflikte und überfällige Rechnungen ab. Die Farbe für Eingabefelder gilt auch auf den Anmelde- und Passwortseiten. Die Textfarbe auf diesen drei Farben richtet sich nach dem Kontrast. Bereits eingestellte Farben bleiben bei der Einführung unverändert.

Die vollflächige Farbe für Löschaktionen ist Löschbestätigungen und abgesetzten Gefahrenbereichen vorbehalten. Wiederkehrende Entfernen-Aktionen und Löschen neben anderen Aktionen zeigen sie als Rahmen und Schrift. Aus den eingestellten Farben leitet die Oberfläche Kontrastfarben ab: gedämpfter Text, Platzhalter und abgeleitete Schrift erreichen mindestens 4,5:1, Eingaberahmen und ausgeschaltete Schalter mindestens 3:1. Checkboxen und Optionsfelder nutzen die Akzentfarbe. Die eingestellten Farben selbst bleiben unverändert. Der Browser merkt sich die zuletzt geladenen Farben und wendet sie beim nächsten Laden sofort an.

**Anwendungsname**

Der Name hat 1 bis 80 Zeichen. Der Seed-Name ist „Praxisverwaltung“. Er erscheint in der Sidebar, im Browser-Titel und auf der Login-Seite. Der Browser-Titel lautet „<Seitenname> – <Anwendungsname>“ und enthält keine Patientennamen. Ein leerer Name wird abgelehnt. Die Änderung schreibt ein AuditEvent.

**Praxis-Logo**

Das Logo liegt unter `/data/branding/` als SVG, PNG oder WebP, höchstens 1 MB. Ein SVG darf kein Skript enthalten. Die Datei ersetzt das bisherige Logo. Das Original bleibt erhalten. Es erscheint in der Sidebar, auf der Login-Seite, im Patientenportal, in den Mails und auf dem Briefbogen der Rechnung. Für Mails entsteht eine PNG-Fassung, eingebettet ohne externes Nachladen. In der Sidebar steht es zentriert und proportional skaliert, im kompakten Kopfbereich bis etwa 100 Pixel hoch, ohne die Navigation zu verdrängen. Auf der Login-Seite steht es zentriert und proportional, bis etwa 200 bis 300 Pixel hoch. Ein breites Logo nutzt die verfügbare Breite und bleibt dabei unverzerrt. Auf schmalen Ansichten bleibt es erkennbar, die Navigation bleibt bedienbar. Fehlt das Logo, bleibt die bisherige Textmarke in ihrer bisherigen Größe. Löschen stellt diesen Stand nach einer Bestätigung wieder her. Die Anzeigegröße ändert die App-Icons nicht. Name und Logo sind ohne Sitzung lesbar, damit die Login-Seite sie zeigt. Der Upload und das Löschen schreiben ein AuditEvent.

**App-Icon**

Aus dem Logo oder aus einem eigenen quadratischen Bild entstehen die Icons für den Browser-Tab, die Web-App und Mobilgeräte. Das eigene Icon ist SVG, PNG, JPEG oder WebP, höchstens 1 MB, quadratisch. Ein SVG darf kein Skript enthalten. Ein nicht quadratisches Bild wird abgelehnt. Liegt ein eigenes Icon, gilt es. Sonst entstehen die Icons aus dem Logo; ein nicht quadratisches Logo wird dafür in ein Quadrat gesetzt. Das jeweilige Original bleibt neben den Ableitungen liegen. Löschen des eigenen Icons fällt nach einer Bestätigung auf das Logo zurück, sonst auf das mitgelieferte Zeichen. Die Icon-Dateien sind ohne Sitzung abrufbar. Der Upload und das Löschen schreiben ein AuditEvent.

Uploads erfolgen über die Zeile als Drop-Fläche. Eine ungültige Datei wird mit einer verständlichen Meldung abgelehnt.

### 3.12 Rechnungslayout

Die Administration pflegt das Rechnungslayout der Praxis auf der Seite Briefpapier, Art Rechnung. Nur die Rolle Administrator ändert es. Die Oberfläche blendet den Bereich sonst aus, die Schnittstelle antwortet mit 403. Maße folgen dem Muster aus OIM, gelten aber für die eine Praxis. Das Briefpapier der Rechnung liegt auf derselben Seite, die Schriften auf der eigenen Seite Schriften (Abschnitt 3.14). Die bisherige Adresse `/administration/rechnungslayout` leitet auf Briefpapier, Art Rechnung, weiter.

**Formatgröße**

Die Rechnung hat DIN A4, DIN A5 oder Letter. Die Voreinstellung ist DIN A4. Die Maße gelten in Millimetern auf dem gewählten Format. Ein Maß über den Seitenrand des Formats wird abgelehnt. Die Live-Vorschau zeigt dasselbe Format. Die nächste ausgestellte Rechnung verwendet die gespeicherte Formatgröße.

**Briefpapier der Rechnung**

Je Seite gibt es ein Briefpapier: erste Seite und Folgeseiten. Die Datei ist PDF oder SVG, höchstens 8 MB. Ein SVG darf kein Skript enthalten. Die Dateien liegen unter `/data/letterheads/`. Der Upload ersetzt das bisherige Briefpapier derselben Seite. Löschen stellt nach einer Bestätigung den gezeichneten Bogen aus den Praxisdaten wieder her, auf der Folgeseite zuerst das Briefpapier der ersten Seite. Uploads erfolgen über Drop-Flächen, per Ablegen und per Auswahl. Eine ungültige Datei wird mit einer verständlichen Meldung abgelehnt. Für mehrseitige, beschädigte und verschlüsselte PDFs gilt Abschnitt 3.14.

**Maße**

Die Maße stehen in Millimetern auf dem gewählten Format und liegen in der Datenbank. Einstellbar sind das Adressfeld (links, oben, Breite, Höhe), der Datenblock (Abstand rechts, oben), der Beginn des Inhalts auf der ersten Seite und auf Folgeseiten, der Abstand zum Seitenende, die Seitenzahl (links, oben), die Kantenlänge des GiroCodes, die rechte Kante und der Innenabstand der Tabellenzeilen. Der Datenblock bleibt rechtsbündig: die Werte enden am Abstand zum rechten Seitenrand, die Beschriftungen stehen links daneben. Der Abstand gilt unabhängig von der rechten Kante der Tabelle und des GiroCodes. Die Voreinstellung auf DIN A4: Adressfeld 24/53/85/40, Datenblock Abstand rechts 10 und oben 53, Inhalt ab 100 bzw. 28, Seitenende 26 bzw. 26, Seitenzahl 155/273, GiroCode 32, rechte Kante 200, Zeilenabstand 1,2. Für DIN A5 und Letter gelten angepasste Voreinstellungen. Für Folgeseiten ohne eigenes Briefpapier und die Seitenzahl gilt Abschnitt 3.14. Ein Maß außerhalb der zulässigen Spanne oder über den Seitenrand wird abgelehnt. Unter jedem Maß, auch bei den übrigen Dokumentarten, steht die zulässige Spanne für das gewählte Format. Liegt ein Wert außerhalb, ist das Feld markiert. Ein negativer Abstand oder ein Datenblock, der in das Adressfeld oder über den linken Rand läuft, wird abgelehnt. Gespeicherte Werte des früheren Feldes „Datenblock, links“ bestimmen das Aussehen nicht und werden bei der Übernahme durch Seitenbreite minus rechter Kante ersetzt. Bereits ausgestellte Rechnungs-PDFs bleiben unverändert.

**Schriften**

Schriftfamilien lassen sich als TrueType oder OpenType hochladen, höchstens 2 MB je Datei. Mehrere Schnitte derselben Familie (normal, fett, kursiv, fett kursiv) gehören zusammen. Die Dateien liegen unter `/data/fonts/`. Familie und Schnitt liest die Anwendung aus der Datei. Eine ungültige Datei wird mit einer verständlichen Meldung abgelehnt. Uploads erfolgen über Drop-Flächen, per Ablegen und per Auswahl.

Die Administration wählt eine Familie für den Rechnungstext. Dieselbe Familie gilt für Briefe, Atteste, Einverständniserklärungen und Rezepte. Fehlt ein Schnitt, bleibt der Text im vorhandenen Schnitt derselben Familie. Ohne Auswahl gilt die bisherige Standardschrift. Eine verwendete Schrift lässt sich nicht löschen. Speichern, Upload und Löschen schreiben ein AuditEvent.

**Vorschau**

Die Administration zeigt eine Live-Vorschau derselben Maße, des Formats und des hochgeladenen Bogens, getrennt für die erste Seite und die Folgeseite. Ungespeicherte Maßänderungen erscheinen sofort in der Vorschau. Die nächste ausgestellte Rechnung verwendet den gespeicherten Stand. Speichern, Upload und Löschen schreiben ein AuditEvent.

### 3.13 Mitarbeiter-OTP

Jeder angemeldete Mitarbeiter aktiviert OTP für das eigene Konto im Profil. Das Patientenportal bleibt unverändert: dort gilt weiter der Einmalcode aus Abschnitt 3.5.

Zwei Methoden, genau eine je Konto:

- Authenticator-App: die Anwendung erzeugt ein Geheimnis, zeigt einen QR-Code und das Geheimnis zur manuellen Eingabe. Das Geheimnis liegt mit dem Schlüssel aus der Konfiguration verschlüsselt. Die Oberfläche und die Leseschnittstelle zeigen es nach der Aktivierung nicht mehr.
- E-Mail: ein sechsstelliger Code geht an die hinterlegte E-Mail. Fehlt eine gültige Adresse, wird diese Methode abgelehnt. Gespeichert wird nur der Hash. Der Code gilt zehn Minuten und nur einmal. Fünf Fehlversuche sperren ihn. Im Versand-Debugmodus liegt die Mail unter `/_debug/` und geht nicht an die Mitarbeiteradresse.

Die Aktivierung beginnt mit der gewählten Methode. OTP ist erst aktiv, nachdem der angezeigte oder gesendete Code korrekt bestätigt wurde. Ein falscher, abgelaufener oder gesperrter Code lässt OTP aus. Ein erneuter Start ersetzt den unbestätigten Stand. Wechsel der Methode und Abschalten verlangen den aktuellen Code der aktiven Methode. Abschalten entfernt Geheimnis und Methode.

Nach der Aktivierung verlangt die Anmeldung nach Benutzername und Passwort den OTP-Code. Ohne richtigen Code entsteht keine Sitzung. Bei der E-Mail-Methode sendet die Anwendung den Code nach dem richtigen Passwort. Fünf Fehlversuche beenden den zweiten Schritt; die Anmeldung beginnt dann von vorn. Die Antwort bei einem Fehlversuch nennt nicht, welcher Faktor falsch war.

Die Mitarbeiter-Anmeldung zählt Fehlversuche je Benutzername und je Absenderadresse. Nach fünf falschen Passwörtern desselben Benutzernamens ist die Anmeldung für 15 Minuten gesperrt. Nach 20 Fehlversuchen derselben Absenderadresse gilt dieselbe Sperre. Die Oberfläche zeigt „Zu viele Fehlversuche. Bitte versuchen Sie es in 15 Minuten erneut.“ Eine erfolgreiche Anmeldung setzt den Zähler des Benutzernamens zurück. Die Sperre gilt auch, wenn danach das richtige Passwort kommt.

Mitarbeiter können ihr Passwort über „Passwort vergessen“ zurücksetzen. Der Link gilt 15 Minuten und nur einmal. Die Antwort verrät nicht, ob ein Konto existiert. Steht in der Konfiguration eine öffentliche Adresse (`app.publicUrl`), verwendet der Link in der Mail diese Adresse, unabhängig von Origin und Host des Aufrufs. Fehlt die öffentliche Adresse, entsteht der Link aus dem Aufruf.

Bestehende Sitzungen bleiben gültig, bis sie ablaufen. Neue Anmeldungen beachten den aktuellen Stand.

Läuft die Anmeldung eines Mitarbeiters während der Arbeit ab, führt die Oberfläche ohne Rückfrage zur Anmeldeseite und zeigt „Ihre Sitzung ist abgelaufen. Bitte melden Sie sich erneut an.“ Nach erneuter Anmeldung öffnet sich die zuvor geöffnete Seite einschließlich ihrer Parameter. Das gilt nur für interne Seiten der Mitarbeiterverwaltung. Eine bewusste Abmeldung merkt sich keine Seite. Scheitert das Laden einer Liste, zeigt die Seite den Fehler und keinen Leerzustand.

Die Umgebungsvariable `DISABLE_OTP=true` schaltet die OTP-Abfrage global ab, etwa wenn eine Methode ausfällt. Ist sie gesetzt, gelingt die Anmeldung mit Benutzername und Passwort, auch wenn OTP am Konto aktiv ist. Fehlt die Variable oder ist sie nicht wahr, gilt wieder die Einstellung des Kontos. Aktivieren und Abschalten im Profil bleiben möglich. Das Patientenportal liest diese Variable nicht.

Aktivieren, Wechsel und Abschalten schreiben ein AuditEvent ohne Geheimnis und ohne Code.

### 3.14 Briefpapier

Die Administration hinterlegt unter Briefpapier je Art Rechnung, Brief, Attest, Einverständnis und Rezept ein eigenes Briefpapier, die Formatgröße und die Maße. Für die Art Rechnung liegen dort auch die Maße aus Abschnitt 3.12. Nur die Rolle Administrator ändert es. Die Oberfläche blendet den Bereich sonst aus, die Schnittstelle antwortet mit 403. „Für alle Dokumentarten übernehmen“ kopiert das Briefpapier der gewählten Art auf die übrigen Arten. Ein Bestätigungsdialog nennt vorher, welche Dateien auf welche Arten kopiert werden. Format und Maße werden dabei nicht kopiert. Das Briefpapier der Rechnung bleibt in den Dateien von Abschnitt 3.12.

**Aufbau der Seite**

Alle Arten einschließlich Rechnung nutzen denselben Aufbau. Oben steht die Auswahl der Art, rechts daneben abgesetzt der Zugang „Schriften“. Darunter stehen in einer kompakten Zeile die Formatgröße, der Zustand des Briefpapiers der gewählten Seite (hinterlegt oder Standard) mit „Löschen“ und „Für alle Dokumentarten übernehmen“.

Es gibt eine kompakte Upload-Fläche. Der Umschalter „Erste Seite / Folgeseite“ bestimmt gemeinsam die Seite für Upload, Zustand und Vorschau. Ablegen und Dateiauswahl sind möglich; erlaubte Formate und Höchstgröße stehen daneben.

Links stehen die Maße in einklappbaren Gruppen je Baustein: Adressfeld (bzw. Patientenblock), Datum bzw. Datenblock, Inhalt und Ränder, Seitenzahl, bei Rechnungen zusätzlich GiroCode und Tabelle. Jedes Feld trägt die Einheit mm. Abgeschaltete Bausteine blenden ihre Maße aus. Rechts steht die Vorschau, höchstens so hoch wie der sichtbare Bereich und beim Scrollen mitlaufend. Ein Klick vergrößert sie. Auf schmalen Bildschirmen steht sie unter den Maßen.

Ein gemeinsamer Button „Speichern“ übernimmt Format und Maße und ist nur bei Änderungen aktiv. Vor dem Verlassen und vor dem Wechsel der Art mit ungespeicherten Änderungen fragt die Anwendung nach. Der Upload wirkt sofort, Löschen sofort nach der Bestätigung. Passen die Maße nach einem Formatwechsel nicht mehr oder galten bei Brief, Attest, Einverständnis und Rezept noch die Voreinstellungen, setzt die Oberfläche die Voreinstellungen des neuen Formats ein.

„Maße auf Standard zurücksetzen“ gibt es je Art einschließlich Rechnung. Vorher nennt ein Bestätigungsdialog jedes betroffene Maß mit bisherigem und neuem Wert. Nach der Bestätigung stehen im Formular die Voreinstellungen der Art für das gewählte Format, einschließlich Inhaltsbeginn der Folgeseiten, Abständen zum Seitenende und Seitenzahl. Übernehmen Folgeseiten das Briefpapier der ersten Seite, gilt die dafür vorgesehene Voreinstellung (siehe „Folgeseiten ohne eigenes Briefpapier“). Briefpapier, Formatgröße und die Auswahl der aktiven Bausteine bleiben unverändert. Gespeichert wird erst mit „Speichern“. Entsprechen alle angezeigten Maße bereits den Voreinstellungen, ist die Aktion gesperrt. Ohne diese Aktion bleiben gespeicherte Maße unverändert. Bereits erzeugte PDFs bleiben immer unverändert.

**Formatgröße**

Brief, Attest und Einverständnis haben DIN A4, DIN A5 oder Letter. Die Voreinstellung ist DIN A4. Das Rezept hat DIN A5, DIN A6 oder eine eigene Größe aus Höhe und Breite in Millimetern. Die Voreinstellung des Rezepts ist DIN A5. Die eigene Größe liegt zwischen 50 und 420 mm je Kante. Eine ungültige Größe wird abgelehnt. Die nächste erzeugte PDF dieser Art verwendet die gespeicherte Formatgröße. Bereits erzeugte PDFs bleiben unverändert.

**Vorlage**

Je Art gibt es ein Briefpapier der ersten Seite und optional eines der Folgeseiten. Die Datei ist PDF oder SVG, höchstens 8 MB. Ein SVG darf kein Skript enthalten. Die Dateien liegen unter `/data/document-letterheads/`. Der Upload ersetzt die bisherige Datei derselben Art und Seite. Löschen der ersten Seite stellt den gezeichneten Briefbogen aus den Praxisdaten wieder her. Löschen der Folgeseite lässt zuerst das Briefpapier der ersten Seite gelten, sonst den gezeichneten Bogen. Ohne Upload entsteht das Dokument mit dem Standardlayout aus den Praxisdaten. Uploads erfolgen über Drop-Flächen, per Ablegen und per Auswahl. Eine ungültige Datei wird mit einer verständlichen Meldung abgelehnt.

**Mehrseitige PDFs**

Das Folgende gilt für alle Arten einschließlich Rechnung. Einseitige PDFs und SVGs werden ohne Rückfrage hochgeladen. Hat ein PDF mehr als eine Seite, zeigt ein Dialog vor dem Speichern Miniaturen der ersten beiden Seiten und bietet an:

- „Beide Seiten übernehmen“: Seite 1 wird Briefpapier der ersten Seite, Seite 2 das der Folgeseiten. Gespeichert werden beide oder keine.
- „Nur die erste Seite verwenden“: Seite 1 wird für die gerade gewählte Seite gespeichert.
- „Abbrechen“: Es wird nichts gespeichert.

Beim Upload für die erste Seite ist „Beide Seiten übernehmen“ vorausgewählt, beim Upload für Folgeseiten „Nur die erste Seite verwenden“. Ab drei Seiten weist der Dialog darauf hin, dass alle weiteren Seiten ignoriert werden. Ersetzt die Auswahl ein vorhandenes Briefpapier, weist er ebenfalls darauf hin. Der Server trennt die Seiten und speichert einseitige PDFs als Vektorgrafik. Bereits hinterlegte mehrseitige PDFs bleiben erhalten; Vorschau und Erzeugung verwenden ihre erste Seite. Beschädigte oder verschlüsselte PDFs werden mit einer verständlichen Meldung abgelehnt.

Liegt ein Briefpapier, liegt es unter dem Inhalt. Fehlt es, zeichnet die Anwendung den Briefbogen aus den Praxisdaten. Die Folgeseite nutzt ihr eigenes Briefpapier, sonst das der ersten Seite, sonst denselben gezeichneten Bogen.

**Abstände**

Je Art Brief, Attest, Einverständnis und Rezept stellt die Administration den Inhaltsbeginn der ersten Seite und der Folgeseiten, den Abstand zum Seitenende der ersten Seite und der Folgeseiten sowie den linken und den rechten Rand in Millimetern ein. Der Inhaltsbeginn der ersten Seite ist der Beginn von Titel und Text. Bis zur ersten Änderung gelten die Voreinstellungen der Art und des Formats. Ein Maß außerhalb der Seite oder ein zu kleiner Inhaltsbereich wird abgelehnt. Die nächste erzeugte PDF dieser Art verwendet den gespeicherten Stand. Bereits erzeugte PDFs bleiben unverändert.

**Bausteine**

Je Art Brief, Attest, Einverständnis und Rezept sind diese Bausteine einstellbar. Die Tabelle nennt die Voreinstellung:

| Baustein | Maße | Brief | Attest | Einverständnis | Rezept |
| --- | --- | --- | --- | --- | --- |
| Adressfeld | links, oben, Breite, Höhe | an | an | aus | aus |
| Patientenblock | links, oben | aus | aus | an | an |
| Datum | Abstand rechts, oben | an | an | an | an |
| Dokumentart unter dem Datum | folgt dem Datum | aus | aus | aus | aus |
| Seitenzahl | links, oben | nur bei mehreren Seiten | nur bei mehreren Seiten | nur bei mehreren Seiten | aus |

- Adressfeld und Patientenblock schließen sich aus. Wählbar sind Adressfeld, Patientenblock oder keiner. Das Adressfeld zeigt Anrede, Name, Straße mit Hausnummer sowie PLZ und Ort. Der Patientenblock zeigt Name und „geb. TT.MM.JJJJ“.
- Das Datum ist rechtsbündig. Wie beim Datenblock der Rechnung endet es am Abstand zum rechten Seitenrand. Die Dokumentart steht rechtsbündig darunter. Ist das Datum aus, steht sie selbst an dieser Stelle.
- Die Seitenzahl lautet „Seite 1 von 2“ und beginnt am eingestellten Abstand links. Wählbar sind „Aus“, „Nur bei mehreren Seiten“ und „Immer“.
- Adressfeld, Patientenblock, Datum und Dokumentart stehen nur auf der ersten Seite. Zu lange Zeilen werden verkleinert, damit sie in ihre Fläche passen.
- Für jedes Format gibt es Voreinstellungen. Auf DIN A4, DIN A5 und Letter entsprechen Adressfeld, Datum und der linke Abstand der Seitenzahl den Voreinstellungen der Rechnung; der Patientenblock beginnt an der Stelle des Adressfelds. Für DIN A6 und eigene Größen werden die Werte an das Format angepasst.
- Die zulässigen Spannen folgen dem Rechnungslayout. Geprüft werden nur aktive Bausteine. Aktive Bausteine dürfen sich nicht überdecken. Der Inhalt der ersten Seite beginnt unter Adressfeld, Patientenblock, Datum und Dokumentart. Die Seitenzahl liegt außerhalb des Inhaltsbereichs. Verstöße werden mit einer verständlichen Meldung abgelehnt.
- Vor dieser Fassung gespeicherte Abstände bleiben erhalten. Liegt der gespeicherte Inhaltsbeginn der ersten Seite über dem Ende eines aktiven Bausteins, rückt er bei der Umstellung darunter. Reicht der Platz dafür nicht, rücken die Bausteine nach oben.
- „Maße übernehmen von …“ kopiert die gemeinsamen Maße der Rechnung oder einer anderen Art gleichen Formats in das Formular. Von der Rechnung kommen Adressfeld, Datenblock als Datum, Inhaltsbeginn, Abstand zum Seitenende und Seitenzahl; der Patientenblock übernimmt die Lage des Adressfelds. Welche Bausteine aktiv sind, bleibt. Gespeichert wird erst mit „Speichern“.

**Folgeseiten ohne eigenes Briefpapier**

Das Folgende gilt für alle Arten einschließlich Rechnung. Nutzen Folgeseiten das Briefpapier der ersten Seite, erklärt ein Hinweis an der Folgeseite, dass deren Kopfbereich auch dort steht. Er empfiehlt ein eigenes Briefpapier für Folgeseiten oder einen Inhaltsbeginn unter dem Kopfbereich.

Solange für eine Art noch keine Maße gespeichert sind und Folgeseiten das Briefpapier der ersten Seite nutzen, liegt der voreingestellte Inhaltsbeginn der Folgeseiten mindestens beim Inhaltsbeginn der ersten Seite. Mit eigenem Folgeseiten-Briefpapier oder ohne Briefpapier gilt für Brief die Voreinstellung, die unter einem üblichen Kontaktblock oben rechts beginnt und über einem Fußblock endet: auf DIN A4 Inhaltsbeginn der Folgeseiten 53 mm und Abstand zum Seitenende 32 mm. Die übrigen Arten behalten die bisherige Voreinstellung. Gespeicherte Maße bleiben unverändert. Gespeicherte Maße bleiben unverändert; alle vor dieser Fassung angelegten Maße gelten als gespeichert. Beginnt der Inhalt der Folgeseiten bei übernommenem Briefpapier oberhalb eines festen Schwellwerts, erscheint ein Hinweis. Der Schwellwert ist der voreingestellte obere Abstand der Kopfbausteine (Adressfeld bzw. Patientenblock und Datum, bei Rechnungen Adressfeld und Datenblock) des gewählten Formats: 53 mm auf DIN A4, 38 mm auf DIN A5, 50 mm auf Letter und 33 mm auf DIN A6. Auf eigenen Größen gilt der an das Format angepasste voreingestellte Wert. Sobald der Inhalt den Schwellwert erreicht, entfällt der Hinweis. Der eingestellte Inhaltsbeginn der ersten Seite und die eingestellte Lage der Bausteine spielen keine Rolle. Grafiken des hochgeladenen Briefpapiers werden nicht erkannt.

Die voreingestellte Seitenzahl liegt in einem eigenen Streifen unter dem Inhalt. Der Abstand zum Seitenende ist dafür vergrößert, sodass darunter der bisherige Rand für den Fußbereich frei bleibt. Auf eigenen Formaten unter 100 mm Höhe oder bei zu wenig Platz entfällt der zusätzliche Streifen. Am Feld „Seitenzahl: Abstand oben“ steht, wo die Seitenzahl über oder unter dem Inhalt liegen kann und dass eine Überdeckung von Grafiken oder Text des Briefpapiers nicht geprüft wird. Bei Rechnungen wird auch eine Überdeckung des Inhalts weiterhin nicht abgelehnt. Bereits erzeugte PDFs bleiben unverändert.

**Vorschau**

Die Vorschau zeigt das hinterlegte Briefpapier und die aktiven Bausteine an ihrer Position. Für erste Seite und Folgeseite liegt der Inhaltsbereich halbtransparent über dem Briefpapier, einschließlich der Ränder und des Folgeseiten-Starts. Das gilt für alle Arten einschließlich Rechnung. Ein PDF-Briefpapier erscheint als Bild seiner ersten Seite und füllt die Fläche wie in der erzeugten PDF. Während des Ladens und bei einem Fehler erscheint ein kurzer Hinweis. PDF-Vorschau (Abschnitt 3.9) und erzeugte PDF verwenden dieselbe Erzeugung. Der Fließtext behält seine Absatzabstände über Seitenumbrüche.

**Schriften**

Briefe, Atteste, Einverständniserklärungen und Rezepte verwenden die Schriftfamilie aus Abschnitt 3.12. Fehlt ein Schnitt, bleibt der Text im vorhandenen Schnitt derselben Familie. Ohne Auswahl gilt die bisherige Standardschrift.

Die eigene Seite „Schriften“ (`/administration/briefpapier/schriften`) führt zurück zum Briefpapier und weist darauf hin, dass die Schrift für alle Dokumente gilt. Je Familie zeigt eine Zeile Name, Schriftprobe, Anzahl der Schnitte und die Kennzeichnung der aktiven Familie. Dort wird die aktive Familie gewählt und gespeichert. Aufgeklappt erscheinen die Schnitte mit ihrem Namen aus der Datei. Als verwendet gekennzeichnet sind nur die Schnitte, die die PDF-Erzeugung tatsächlich nutzt. Schnitte der aktiven Familie lassen sich weiterhin nicht löschen. Die übrigen Schnitte werden nach einer Bestätigung gelöscht. Der Upload liegt auf dieser Seite.

Speichern der Formatgröße, der Abstände und Bausteine, Upload und Löschen schreiben ein AuditEvent.

### 3.15 Speicherverhalten

Eingabefelder, Auswahlfelder und das Wochentags-Raster der Kalenderzeiten einschließlich „geschlossen“ speichern mit einem „Speichern“ je Abschnitt. Das gilt auch für Formatgröße und Maße unter Briefpapier (gemeinsam), für die Schriftfamilie unter Schriften und für den Titel eines gespeicherten Dokuments. Eigenständige Schalter wie Aktiv, Portal-Freigabe, Zeitplan, Versand-Debugmodus und die Schalter unter Administration → Rechnungseinstellungen speichern sofort.

Liegen auf einer Einstellungsseite der Administration, in einer E-Mail-Vorlage, in einer Dokumentvorlage, beim Erzeugen eines Dokuments oder Rezepts, in einem Dokumenttitel, auch vor dem Hochladen, in einer Anamnese-Vorlage, beim Erfassen einer Einwilligung, beim Ändern des Passworts im Profil oder in einem Formular zum Anlegen oder Ändern von Patienten, Sitzungen, Terminen, Therapieplänen, Anamnesen in der Praxis und Benutzern oder zum Ausstellen einer Rechnung ungespeicherte Änderungen, fragt die Anwendung vor dem Verlassen der Seite, vor dem Neuladen, vor „Zurück“, vor dem Abbrechen und vor dem Wechsel des Tabs nach. Der Benutzerdialog fragt ebenso vor dem Schließen über ×, Escape, „Abbrechen“ und einen Klick neben den Dialog. Erst die Bestätigung verwirft die Änderungen, „Hier bleiben“ erhält sie. „Abbrechen“ betrifft nur das eigene Formular. Vorbelegte Werte gelten nicht als Änderung. Der Aktiv-Schalter einer Anamnese-Vorlage lässt ungespeicherte Eingaben im Formular stehen.

„Speichern“ steht unten rechts und ist nur bei Änderungen aktiv. Nach erfolgreichem Speichern oder Anlegen in diesen Formularen, nach dem Erzeugen eines Dokuments oder Rezepts, nach dem Hochladen eines Dokuments und nach dem Ausstellen einer Rechnung erscheint ohne Rückfrage eine kurze Bestätigung.

Im Portal wird jede Änderung eines Anamnese-Bogens sofort gespeichert (Abschnitt 3.2). Dort gibt es keine Rückfrage.

### 3.16 Navigation und Darstellung

Vor der Navigation steht ein Sprunglink „Zum Inhalt springen“, der beim ersten Tab sichtbar wird und den Fokus in den Hauptinhalt setzt. Der Bereich „Administration“ in der Navigation ist eingeklappt, solange keine Administrationsseite geöffnet ist, und klappt beim Öffnen einer solchen Seite auf. Der aktive Eintrag bleibt im sichtbaren Bereich. Die Einträge heißen eindeutig, darunter „Termineinstellungen“ und „Rechnungseinstellungen“.

Eine unbekannte Adresse in der Mitarbeiterverwaltung zeigt „Seite nicht gefunden“ mit einem Link zur Übersicht. Ohne Anmeldung führt sie wie jede geschützte Seite zur Anmeldung. Die bisherigen Weiterleitungen, das Patientenportal und die öffentlichen Download-Links bleiben unverändert.

Drop-Flächen haben einen eigenen Button für die Dateiauswahl. Fehlermeldungen an Uhrzeitfeldern werden Hilfstechniken gemeldet und sind mit dem Feld verknüpft.

Ab 1024 Pixel Breite steht die Sidebar mit 260 Pixel Breite links. Darunter ist sie eingeklappt und öffnet sich über einen Menü-Button. Nach dem Schließen des Menüs, etwa mit Escape oder „Schließen“, liegt der Fokus wieder auf diesem Button. Nach der Auswahl eines Menüpunkts liegt er im Hauptinhalt der neuen Seite. Bei 768 Pixel und darunter erscheinen die Listen der Patienten, Sitzungen, Rechnungen, Termine und Kalenderkonflikte als Karten; Filter und Aktionen bleiben erreichbar. Ebenso erscheinen dort die Positionen einer Rechnung als Karten, die Text, Menge, Einzelpreis, USt. und Netto jeweils mit Beschriftung zeigen. Die Rechnungs-PDF bleibt davon unberührt. Auf schmalen Ansichten rücken Steuerleiste und Legende des Kalenders enger zusammen, die Reihenfolge der Wochennavigation bleibt. Auf sehr breiten Bildschirmen ist der Hauptinhalt auf 1360 Pixel begrenzt und steht mittig.

**Seitenaufbau**

Seiten beginnen mit einem Seitenkopf, unter dem 20 Pixel Abstand liegen. Jeder Abschnitt steht in einem Bereich mit Überschrift, auch wenn die Seite nur einen hat. Ausgenommen sind der Kalender sowie Kennzahlkarten und Statistik. Die Gesamtlisten der Patienten, Sitzungen und Rechnungen stehen in einem Bereich mit Überschrift und haben die Spalte „Aktionen“. Die globale Sitzungsliste hat kein „Sitzung anlegen“, weil Sitzungen in der Patientenakte entstehen. Der Zurück-Pfeil heißt überall „Zurück“. Auswahlgruppen sehen aus wie Tabs. Anlegen heißt „<Objekt> anlegen“, mit den Ausnahmen „Rechnung erstellen“, „Dokument erstellen“, „Rezept erstellen“ und „Einwilligung erfassen“. Der Button dafür steht oben rechts im Seitenkopf oder im Kopf des Bereichs. Anlegeformulare haben „Abbrechen“ links neben dem Absenden und speichern mit „Anlegen“, Rechnungen mit „Ausstellen“. Auf einer Anlegeseite führt „Abbrechen“ zurück zum Ursprung. Bestehende Einträge der Patientenakte, auch Termine, öffnen als Leseansicht mit „Bearbeiten“ oben rechts im Bereich. Löschen und weitere Aktionen stehen unten im Bereich. Abgesagte und extern geänderte Termine bleiben nur lesbar.

**Formulare**

Pflichtfelder tragen ein `*` an der Beschriftung. Das Formular erklärt es mit „* Pflichtfeld“. Beim Absenden prüft die Oberfläche alle Felder zugleich, ohne die Meldungen des Browsers. Jedes fehlende oder ungültige Feld erhält einen Rahmen in der Farbe für Löschaktionen und eine deutsche Meldung direkt am Feld, beides für Hilfstechniken verknüpft. Der Fokus springt zum ersten fehlerhaften Feld. Die Prüfung in der API bleibt unverändert. Die Vorschau behält ihre deutsche Meldung im Formular. Preise, Dauern, Fristen in Tagen und Maße zeigen ihre Einheit am Feld. Felder einer Zeile sind gleich breit und bündig, auf schmalen Displays stehen sie gleich breit untereinander. Eingabefelder einer Zeile stehen auf gleicher Höhe, auch wenn eine Beschriftung umbricht oder unter einem Feld ein Hinweis oder eine Meldung steht.

**Listen**

In den Listen der Patienten, Sitzungen und Rechnungen stehen Suche, Filter, Sortierung und Seite in der Adresse. Eine Änderung ersetzt den aktuellen Eintrag im Verlauf. „Zurück“, Neuladen und weitergegebene Links zeigen denselben Stand. Bisherige Links mit Filterparametern gelten weiter. Sortiert wird über den gesamten Datenbestand, danach wird geblättert. In der Tabelle sortiert ein Klick auf die Spaltenüberschrift, in der Kartenansicht ein Auswahlfeld. Die Hauptspalte ist als Link erkennbar. Ein Klick auf die übrige Zeile öffnet den Eintrag ebenfalls, außer in Zellen mit Schaltern oder Kontrollkästchen und auf anderen Links. Listen der Patientenakte, der Administration und die Gesamtlisten haben rechts die Spalte „Aktionen“ mit Symbolen, die Tooltip und zugänglichen Namen tragen, und erscheinen bei 768 Pixel und darunter ebenfalls als Karten. Während des ersten Ladens steht ein Ladehinweis anstelle einer leeren Tabelle. Die Status-Schalter in der Patientenliste und in den Sitzungslisten speichern sofort und ohne Rückfrage. Danach bietet ein Hinweis „Rückgängig“ an, das den vorherigen Stand wiederherstellt.

Leere Listen zeigen anstelle eines leeren Tabellenkopfs einen einheitlichen Leerzustand mit kurzer Erklärung. Wo es passt, bietet er eine passende Aktion an, etwa „Filter zurücksetzen“. Der Button zum Anlegen bleibt im Kopf und wird dort nicht wiederholt. Aktionen folgen den Rechten der Rolle.

**Löschen, Zurücksetzen und Bestätigungen**

Nichts wird gelöscht oder auf Standard zurückgesetzt, ohne dass vorher ein Bestätigungsdialog erscheint. „Löschen“ gilt für gespeicherte Daten, „Entfernen“ für Zeilen in noch nicht gespeicherten Formularen wie Rechnungspositionen und Anamnese-Felder. In Listen, Tabellenzeilen und Karten ist der Auslöser ein Mülleimer-Symbol mit Tooltip, zugänglichem Namen und 38 Pixel Klickfläche. Auf Detailseiten, in Formularen und in Dialogen steht der Mülleimer vor dem Text. „Löschung vormerken“, „Löschlauf starten“, „Stornieren“, „Absagen“, „Zurücksetzen“ und „Verwerfen“ behalten ihren Text. Abmelden, „Vormerkung aufheben“, „Einladung erneut senden“, „Filter zurücksetzen“ und Einstellungsschalter bleiben neutral.

Jeder Bestätigungsdialog hat eine Frage als Titel, nennt das betroffene Objekt und beschreibt die Folge. Im Kopf steht ×, darunter folgen „Abbrechen“ und die Bestätigung. Beim Öffnen liegt der Fokus auf „Abbrechen“. Escape und „Abbrechen“ ändern nichts.

Aktionen, die E-Mails versenden, sind sekundär und fragen vorher in einem solchen Dialog nach. Der Dialog nennt, was versendet wird, und soweit möglich die Anzahl der betroffenen Termine oder Empfänger.

---

## 4. Technischer Stack (übernommen aus OIM)

- Monorepo pnpm, NestJS (API), React + Vite + TypeScript (Frontend)
- MariaDB + Prisma
- Docker mit einem Volume für die Daten, als Unterverzeichnisse darin dann z.B.: `/config`, `/invoices`, `/documents`, `/data`, ...
- Session-Auth (HttpOnly-Cookie)
- Sicherheits-Header auf allen Antworten: `Content-Security-Policy` nur für eigene Quellen, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff` und `Referrer-Policy: no-referrer`. Die PDF-Vorschau darf Dateien derselben Anwendung und Blob-Adressen einbetten. `Strict-Transport-Security` setzt der Reverse Proxy.
- Schieberegler für boolesche Werte mit sofortiger Speicherung (Abschnitt 3.15)
- Linke einklappbare Sidebar (Zustand im Browser gemerkt)
- AuditEvent für relevante Änderungen
- Serverseitige PDF-Erzeugung mit Briefbogen und Schriften

---

## 5. Offene Punkte / nächste Entscheidungen

1. CalDAV-Client: Anbindung an bestehende (z. B. Nextcloud, Google, Apple, grommunio)? - Ja!
2. Vorlagen für Terminerinnerungen. - Ja, als E-Mail-Vorlage in Abschnitt 3.9.

---

*Diese SPEC ist ein Arbeitsstand. Sie wird schrittweise verfeinert und mit Versionen versehen. Fachregeln werden nicht still abweichend implementiert.*

## Changelog der Spec

### 0.47 – 31. Dezember 2026

- Absatzabstände bleiben in Dokument-PDFs über Seitenumbrüche erhalten. Die Voreinstellung für Brief lässt auf Folgeseiten Platz für einen Kontaktblock oben rechts und einen Fußblock. Die Briefpapier-Vorschau zeigt den Inhaltsbereich halbtransparent auf erster Seite und Folgeseite. Gespeicherte Maße bleiben unverändert.
- Dokument- und Rezeptdetailseiten löschen mit Bestätigung. Gesamtlisten stehen in Bereichen mit Spalte „Aktionen“. Die Tab-Leiste zeigt Tabs vollständig, `?tab=uebersicht` öffnet die Übersicht. Aktionen, die Mails versenden, fragen vorher nach.

### 0.46 – 31. Dezember 2026

- Im Portal lässt sich ein Anamnese-Bogen erst abschließen, wenn alle Pflichtfelder gefüllt sind. Die Oberfläche und die Schnittstelle prüfen das. Nach dem Abschluss ist der Bogen schreibgeschützt. „Angaben ändern“ öffnet ihn wieder, erneutes Abschließen sendet eine neue Version. Die Praxis sieht „geändert am“ und die vorherige Fassung in den Versionen.
- Das Portal kennzeichnet stornierte Rechnungen deutlich, nennt die Stornorechnung und erklärt, dass keine Zahlung nötig ist. Rechnung und Storno verweisen aufeinander. Das Original-PDF bleibt unverändert. Download-Buttons tragen die Rechnungsnummer. Termine haben eine Leermeldung. Die Anmeldeseite zeigt die Praxisdaten auch direkt nach dem Abmelden. Die Navigation steht auf schmalen Displays in zwei Spalten.
- Beim Anlegen eines Dokuments oder Rezepts steht der Schalter für die Portal-Freigabe. Die Dokumentliste zeigt den Freigabestatus. Voreinstellung bleibt: nicht freigegeben.

### 0.45 – 31. Dezember 2026

- Der Passwort-Reset-Link der Mitarbeiter verwendet `app.publicUrl`, sobald die Adresse gesetzt ist.
- Fehlversuche der Mitarbeiter-Anmeldung sperren Benutzername und Absender vorübergehend. Portal-Codes haben eine Sperrzeit beim Neuanfordern, eine Obergrenze je Zeitfenster, und Fehlversuche gelten über neue Codes hinweg.
- Alle Antworten tragen Sicherheits-Header. Die PDF-Vorschau bleibt in der eigenen Oberfläche möglich. HSTS setzt der Reverse Proxy.

### 0.44 – 30. Dezember 2026

- Der Schutz vor ungespeicherten Änderungen gilt auch für Anamnese-Vorlagen, Anamnesen in der Praxis, Einwilligungen, den Titel vor dem Hochladen, den Benutzerdialog und das Ändern des Passworts. Das sofortige Speichern der Anamnese im Portal bleibt unverändert.
- Rechnungspositionen erscheinen bis 768 Pixel als Karten. Nach dem Schließen des Menüs liegt der Fokus auf dem Menü-Button, nach einer Auswahl im Inhalt.
- Unter Briefpapier lassen sich die Maße je Art nach einer Bestätigung auf die Voreinstellungen zurücksetzen. Der Hinweis zum Inhaltsbeginn der Folgeseiten richtet sich nach einem festen Schwellwert je Format.

### 0.43 – 30. Dezember 2026

- Einheitlicher Aufbau der Patientenakte: Bereiche mit Überschrift, Tabellen mit Aktionsspalte, Leseansicht für alle Einträge, „Abbrechen“ auf Anlegeseiten und Pfadnavigation zum Ursprung.
- Dokumente und Rezepte stehen in einer Tabelle. Der Titel wird in der Detailansicht geändert.
- Einheitlicher Seitenaufbau und einheitliche Beschriftungen für Anlegen, Speichern und Zurück. Felder einer Zeile sind gleich breit.

### 0.42 – 30. Dezember 2026

- Löschen und Zurücksetzen auf Standard verlangen immer eine Bestätigung. Darstellung, Bezeichnungen und Bestätigungsdialoge sind einheitlich.
- Weitere Gefahrenaktionen sowie Fehler-, Konflikt- und Überfälligkeitsfarben folgen der Farbe für Löschaktionen.
- Anwendungsname, Logo und App-Icon stehen kompakt in einem Bereich.

### 0.41 – 30. Dezember 2026

- Vorlagentext, Zusatztext und Rezepttext werden im Editor formatiert. Die Formate stehen unter `editor.vorlagen`. Platzhalter lassen sich über ein Menü einfügen.
- Eingesetzte Werte erzeugen keine Formatierung. Vorschau und PDF zeigen die Formatierung. Bestehende Vorlagen bleiben bis zur ersten Änderung ihres Textes reiner Text.

### 0.40 – 30. Dezember 2026

- Felder im Anamnese-Editor sind einklappbar, „Speichern“ läuft mit. Die Detailseite zeigt Status, Link-Gültigkeit und kurze Antworten in zwei Spalten. Der Link eines zugewiesenen Bogens lässt sich nach Rückfrage mit Empfängeradresse erneut senden.
- Die Seiten Versand-Debugmodus und SMTP erklären ihre Wirkung und das Ziel der Testmail.
- Betreff und Text aller ausgehenden Mails lassen sich unter Vorlagen als reiner Text mit Platzhaltern anpassen, mit Vorschau und Zurücksetzen. Code, Link, Schaltfläche und Übersicht setzt weiter das Layout ein.

### 0.39 – 30. Dezember 2026

- Der Kalender zeigt deutlichere Stunden- und Tageslinien, lesbare abgesagte Termine und in der Tagesansicht den gewählten Tag. `/aufgaben` heißt „Kalenderkonflikte“ und zeigt die Anzahl offener Einträge. Leere Listen haben einen einheitlichen Leerzustand.
- Der erste Tab der Patientenakte ist eine Übersicht mit Leseansicht, Schnellaktionen und Kennzahlen. Nach „Sitzungen“ folgt der Tab „Rechnungen“. Der Tab Termine zeigt auch vergangene Termine.
- „Löschung vormerken“ steht abgesetzt unter „Einwilligungen und Patientenportal“. Das Protokoll der Akte ist nach Tagen gruppiert und blättert mit 20 Einträgen. Bei Rezepten steht die Liste über der Erstellung.
- Die Startseite beginnt mit „Heute in der Praxis“ und Schnellaktionen. Monatsgrafiken haben eine Skala, der Hauptinhalt ist in der Breite begrenzt.

### 0.38 – 30. Dezember 2026

- Pflichtfelder tragen ein `*`. Fehler stehen auf Deutsch am jeweiligen Feld. Zahlenfelder zeigen ihre Einheit, Briefpapier-Maße ihre zulässige Spanne und die Aufbewahrungsfrist ihre Entsprechung in Jahren.
- Die Anrede ist eine Auswahl mit freier Eingabe. Gespeicherte Anreden bleiben erhalten. PLZ und Ort stehen nebeneinander.
- Filter, Sortierung und Seite der Patienten-, Sitzungs- und Rechnungsliste stehen in der Adresse. Die Listen lassen sich über den gesamten Bestand sortieren. Status-Schalter in Listen bieten „Rückgängig“ an.
- Aus einer offenen Sitzung lässt sich direkt eine Rechnung anstoßen. Abgerechnete Sitzungen verlinken in Listen, Detail und Änderungsverlauf auf ihre Rechnung.

### 0.37 – 30. Dezember 2026

- Jede Seite hat einen eigenen Browser-Titel ohne Patientennamen. Die Pfadnavigation unterhalb eines Patienten nennt seinen Namen und führt in den passenden Tab.
- Die Navigation hat einen Sprunglink zum Inhalt, klappt Administration passend zur geöffneten Seite auf und heißt dort „Termineinstellungen“ und „Rechnungseinstellungen“. Unbekannte Adressen zeigen „Seite nicht gefunden“.
- Die Sidebar ist schmaler und wird unter 1024 Pixel zum Menü. Patienten-Tabs stehen einzeilig. Listen erscheinen bis 768 Pixel als Karten, die Kalenderleiste wird kompakter.
- Ohne eigenes Folgeseiten-Briefpapier beginnt der Inhalt in der Voreinstellung unter dem Kopfbereich. Die Seitenzahl steht voreingestellt unter dem Inhalt. Gespeicherte Maße bleiben erhalten.

### 0.36 – 30. Dezember 2026

- Die Rechnungsliste zeigt Statuskennzeichen, Trefferzahl und Summe ohne Stornierungen. Aktive Filter lassen sich gemeinsam zurücksetzen.
- Die Rechnungsdetailseite zeigt den Versandstatus. Bei bezahlten Rechnungen gilt die Erinnerung als erledigt, bei stornierten entfällt sie.
- Der Mailversand beim Ausstellen ist abwählbar. Die Dialoge vor Ausstellung und Stornierung nennen die Empfängeradresse. Die Vorschau prüft SMTP nicht mehr.
- Die Sitzungsauswahl zeigt einen Textauszug. Eingebettete PDFs öffnen ohne Seitenleiste, fehlende Pflichtangaben vor der Vorschau erscheinen auf Deutsch.

### 0.35 – 30. Dezember 2026

- PDF-Briefpapier erscheint in der Vorschau als Bild. Mehrseitige PDFs fragen vor dem Speichern nach und werden als einseitige PDFs abgelegt.
- Brief, Attest, Einverständnis und Rezept haben einstellbare Bausteine für Adressfeld oder Patientenblock, Datum, Dokumentart und Seitenzahl.
- Die Seite Briefpapier ist für alle Arten gleich und kompakter aufgebaut. Schriften liegen auf einer eigenen Seite.

### 0.34 – 30. Dezember 2026

- Rechnungspositionen übernehmen den Sitzungsinhalt vollständig, mehrzeilig und mit Formatierung. Der Positionstext wird im Editor bearbeitet; die Formate stehen unter `editor.rechnungen`.
- Die Grenze für Positionstexte liegt bei 30 000 Zeichen. Lange Positionen laufen in der PDF über Seitenumbrüche.
- ZUGFeRD-XML und YAML erhalten reinen Text. Früher ausgestellte Positionen bleiben reiner Text.

### 0.33 – 30. Dezember 2026

- Eine abgelaufene Mitarbeiter-Anmeldung führt mit Hinweis zur Anmeldeseite und danach zurück zur zuvor geöffneten Seite. Ladefehler in Listen zeigen keinen Leerzustand.
- Der Schutz vor ungespeicherten Änderungen gilt auch für Patienten, Sitzungen, Termine, Therapiepläne und die Rechnungsausstellung. Erfolgreiches Speichern wird kurz bestätigt.
- Kontrastfarben werden aus den eingestellten Farben abgeleitet. Die vollflächige Löschfarbe bleibt Bestätigungen und Gefahrenbereichen vorbehalten.

### 0.32 – 30. Dezember 2026

- Sitzungsnotizen und Therapiepläne werden in einem gemeinsamen Editor mit Werkzeugleiste bearbeitet. Die erlaubten Formate stehen je Bereich in `/config/config.yaml`.
- Unveränderter Inhalt bleibt beim Speichern unverändert. Einfache Zeilenumbrüche bleiben in Editor, Ansicht und Auszügen sichtbar.
- Auszüge und übernommene Rechnungstexte zeigen maskierte Zeichen ohne Backslash.

### 0.31 – 30. Dezember 2026

- Rechnungen, Dokumente aus Vorlagen und Rezepte haben vor dem Erstellen eine PDF-Vorschau mit der Kennzeichnung „VORSCHAU“.
- Die Vorschau prüft wie das Erstellen, vergibt keine Rechnungsnummer, speichert nichts und versendet nichts.

### 0.30 – 30. Dezember 2026

- Rechnungen lassen sich einmal vollständig stornieren. Es entsteht eine Stornorechnung mit eigener Nummer und negativen Beträgen, auf Wunsch per Mail.
- Übernommene Sitzungen werden durch die Stornierung wieder abrechenbar.
- Stornierte Rechnungen und Stornorechnungen zählen weder als Umsatz noch als offene Rechnungen. Portal und Download kennzeichnen sie.

### 0.29 – 30. Dezember 2026

- Eingaben und Auswahlfelder speichern mit „Speichern“ je Abschnitt, eigenständige Schalter sofort. Vor dem Verlassen mit ungespeicherten Änderungen kommt eine Rückfrage. Die Anamnese bleibt unverändert.
- Erscheinungsbild kennt Farben für Löschaktionen, Eingabefelder und sekundäre Buttons. Die Textfarbe darauf folgt dem Kontrast.

### 0.28 – 30. Dezember 2026

- Vorbelegte Preise im Rechnungsformular stehen mit Komma. Aus Sitzungstexten entfällt nur Markdown-Syntax.
- Die Tagesansicht blättert tageweise. Kalenderzeiten lassen sich auch aus einer Liste wählen.
- Speichern eines Termins ohne Änderung schreibt kein AuditEvent. Der Verlauf nennt die Kenntnisnahme und die Absagefelder.
- Das CalDAV-Protokoll ist eingeklappt. Die Monatsgrafiken zeigen ihre Werte direkt.

### 0.27 – 29. Dezember 2026

- Bei der Abrechnung nach Zeit wird die Stundenmenge auf zwei Nachkommastellen gerundet. Der Betrag entsteht aus dieser Menge und dem Stundensatz.
- Ein extern geänderter Termin bleibt im Kalender zur letzten bestätigten Zeit, bis die Änderung entschieden ist. Die vorgeschlagene Zeit erscheint nur als Hinweis.
- Kalenderzeiten lassen sich eintippen. Externe Kalendereinträge bleiben ohne Klickwirkung.

### 0.26 – 29. Dezember 2026

- Sitzungen lassen sich pauschal oder nach Zeit abrechnen. Die Menge einer Zeitposition steht in Stunden, der Betrag entsteht aus Minuten und Stundensatz. Mehrere Sitzungen eines Patienten stehen als eigene Positionen auf einer Rechnung.
- Der CalDAV-Abgleich liest Windows-Zeitzonen und nennt bei einem unlesbaren Eintrag den Grund. Externe Kalendereinträge erscheinen als nur lesbare Blocker. Ein Rückblick-Zeitraum begrenzt Import und Export vergangener Termine.
- Kalenderzeiten sind je Wochentag einstellbar. Erscheinungsbild speichert die Oberflächen- und Kalenderfarben.
- Die Patienten-Detailseite teilt die Inhalte in Tabs. Vorlagen verwenden deutsche Platzhalter; alte englische Namen bleiben auflösbar.

### 0.25 – 29. Dezember 2026

- Datenschutz steht unter Administration. Jeder Mitarbeiter erreicht die Seite; Heilpraktiker behalten den Löschlauf, die Aufbewahrungsfrist bleibt beim Administrator. `/datenschutz` leitet weiter.
- Briefpapier nimmt die Abstände je Dokumentart und das Rechnungslayout auf. Der Datenblock der Rechnung hat einen Abstand zum rechten Seitenrand. `/administration/rechnungslayout` leitet weiter.
- Der öffentliche Rechnungsdownload sendet den Code beim Aufruf. Ein neuer Code bleibt in der ersten Minute gesperrt.
- Die Rechnungserstellung sucht aktive Patienten statt der vollständigen Auswahlliste.

### 0.24 – 25. Dezember 2026

- Mails nutzen eine gemeinsame HTML-Vorlage mit Logo, Schaltfläche und Praxisdaten. Der Debugmodus legt auch den HTML-Teil ab.
- Portal und Mitarbeiterverwaltung nutzen getrennte Sitzungs-Cookies.
- Das Portal zeigt Praxis, Kontakt, getrennte Termine und einen Weg zurück zur Anmeldung. Der Anamnesebogen fragt vor dem Abschluss nach.
- Die Terminübersicht hat Woche, Tag und Liste. Der Kalenderhinweis erscheint nur bei eingerichtetem CalDAV-Zugang.

### 0.23 – 25. Dezember 2026

- Die Anamnesenliste am Patienten zeigt den Ausfüllstand. Offene Bögen nennen Zuweisung und Ablauf des Links.
- Der Portal-Bereich am Patienten zeigt Empfänger, Zeitpunkt und Ablauf der Einladung. Erneutes Senden verlangt eine Rückfrage. Der Anamnese-Link richtet kein Portal-Konto ein.

### 0.22 – 25. Dezember 2026

- Rechnungen haben den Zahlungsstatus offen oder bezahlt, getrennt von der Zahlungserinnerung. Offene Rechnungen zählen unbezahlte Rechnungen.
- Die Rechnungsliste sucht und filtert. Die PDF gibt der Beschreibung die breiteste Spalte. Die Detailseite zeigt den vollständigen Download-Link.

### 0.21 – 25. Dezember 2026

- Praxisdaten liegen unter Administration. Das Rechnungsformular ändert sie nicht.
- Termine lassen sich absagen. Abgesagte Termine belegen den Kalender nicht und gehen aus dem CalDAV-Kalender.
- Menge und Einzelpreis nehmen Komma oder Punkt. Das Rechnungsformular zeigt Summen und fragt vor dem Ausstellen nach.
- SMTP nutzt die Ports 25, 465 und 587. Port 465 spricht TLS von Beginn an, 25 und 587 STARTTLS.
- Dokumenttitel bleiben nach der Dateiauswahl und nach dem Speichern änderbar.
- Briefpapier und Schrift liegen auf einer gemeinsamen Seite, einschließlich der Rechnung.

### 0.20 – 25. Dezember 2026

- Unter Administration lassen sich die Standardlänge neuer Termine und der Erinnerungszeitraum in Tagen festlegen. Beide Werte speichern sofort.
- Beim Anlegen eines Termins schlägt die Oberfläche das Ende aus der Standardlänge vor. Bestehende Termine bleiben unverändert.
- Ein Job versendet Terminerinnerungen an bestätigte Termine, sobald der konfigurierte Kalendertag in Europe/Berlin erreicht ist.

### 0.19 – 25. Dezember 2026

- Unter Administration lässt sich je Art Brief, Attest, Einverständnis und Rezept ein Briefpapier als PDF oder SVG hinterlegen, getrennt für die erste Seite und optional für Folgeseiten.
- Brief, Attest und Einverständnis haben DIN A4, DIN A5 oder Letter. Das Rezept hat DIN A5, DIN A6 oder eine eigene Größe. Die nächste erzeugte PDF verwendet das gespeicherte Format und das hinterlegte Briefpapier als Hintergrund.
- Ohne Upload bleibt das Standardlayout aus den Praxisdaten. Die Schriftfamilie kommt aus dem Rechnungslayout.

### 0.18 – 25. Dezember 2026

- Das Rechnungslayout kennt die Formatgröße DIN A4, DIN A5 oder Letter. Die nächste Rechnung verwendet das gespeicherte Format.
- Der Nummernkreis ist ein Muster mit `{nummer}`, `{jahr}`, `{monat}` und `{tag}`. Die Startnummer ist einstellbar. Die Voreinstellung bleibt `RE-{jahr}-{nummer}` ab 1.
- Schriftfamilien lassen sich hochladen. Die gewählte Familie gilt für Rechnungen, Briefe, Atteste, Einverständniserklärungen und Rezepte.

### 0.17 – 25. Dezember 2026

- Jeder Mitarbeiter aktiviert OTP im eigenen Profil, per Authenticator-App oder per E-Mail. Die Aktivierung gilt erst nach korrekter Bestätigung des Codes.
- Nach aktiviertem OTP verlangt die Anmeldung neben Benutzername und Passwort den Code. Bestehende Sitzungen bleiben bis zum Ablauf gültig.
- Das Authenticator-Geheimnis liegt verschlüsselt. E-Mail-Codes liegen nur als Hash.
- `DISABLE_OTP=true` schaltet die OTP-Abfrage global ab. Fehlt die Variable, gilt wieder die Einstellung des Kontos.
- Das Patientenportal bleibt unverändert.

### 0.16 – 25. Dezember 2026

- Das Praxis-Logo erscheint in der Sidebar und auf der Login-Seite zentriert, gut lesbar und proportional skaliert. Ohne eigenes Logo bleibt die Textmarke. Die App-Icons bleiben unverändert.

### 0.15 – 24. Dezember 2026

- Beim Anlegen einer Rechnung ist das Feld Name der Praxis leer. Die übrigen Praxisdaten dürfen vorausgefüllt bleiben.
- Datei-Uploads für Dokumente, Briefbogen, Logo, Icon und Schriften laufen über Drop-Flächen, per Ablegen und per Auswahl.
- Patientendokumente dürfen PDF, PNG, JPEG, Text und Markdown sein. PDF, Text und Markdown lassen sich im Browser anzeigen, auch im Portal, wenn sie freigegeben sind. Die Liste zeigt, wo möglich, eine Vorschau der Datei.
- Administrator und Heilpraktiker löschen eine erfasste Einwilligung nach Bestätigung. Das Löschen schreibt ein AuditEvent. Der Assistent wird abgelehnt.

### 0.14 – 24. Dezember 2026

- „Termin anlegen“ auf der Patientenseite wählt diesen Patienten im Formular vor.
- Anlegen und Ändern zeigen eine Wochenansicht mit Kalenderwochen-Auswahl. Freie Zeiten setzen den Beginn. Überlappende Termine sind hervorgehoben; Speichern bleibt nach Bestätigung möglich. Ohne Kalenderansicht bleibt das Formular nutzbar.

### 0.13 – 24. Dezember 2026

- Unter Administration lässt sich das Rechnungslayout der Praxis pflegen: Briefbogen der ersten Seite und der Folgeseiten als PDF oder SVG, Maße für Adressfeld, Datenblock, Inhaltsbeginn, GiroCode und Seitenzahl.
- Die Dateien liegen unter `/data/letterheads/`. Die Maße liegen in der Datenbank. Eine Live-Vorschau zeigt denselben Stand.
- Die nächste ausgestellte Rechnung verwendet den gespeicherten Bogen und die gespeicherten Maße. Ohne Upload bleibt der Briefbogen aus den Praxisdaten. Bereits ausgestellte PDFs bleiben unverändert.

### 0.12 – 24. Dezember 2026

- Unter Administration lassen sich Praxis-Logo, App-Icon und Anwendungsname pflegen. Das Logo ist SVG, PNG oder WebP und erscheint in Sidebar, Login und auf der Rechnung.
- Aus dem Logo oder einem eigenen quadratischen Bild entstehen Favicon und App-Icons. Das Original bleibt. Ohne Upload gelten Name „Praxisverwaltung“ und die bisherige Textmarke.
- Uploads laufen über Drop-Flächen. Name, Logo und Icon-Dateien sind für die Login-Seite und den Browser-Tab ohne Sitzung lesbar.

### 0.11 – 15. Dezember 2026

- Drei Rollen mit denselben Grenzen in Oberfläche und Schnittstelle. Der Assistent stellt keine Rechnung aus, setzt keine Zahlungserinnerung, verwaltet keine Benutzer und startet keine Löschung. Der Heilpraktiker hat die vollen fachlichen Rechte und keine Administration.
- Übersicht mit Umsatz des Jahres und gesamt, offenen Rechnungen, Auslastung und häufigen Behandlungen. Grafiken für Monate und Behandlungen, filterbar nach Kalenderjahr.
- Einwilligungen mit Betreff, Version, Entscheidung und Zeitpunkt der Anwendung.
- Öffnen der Patientenakte schreibt einen Zugriff ins Audit. Änderungen bleiben daneben sichtbar.
- Löschvormerkung setzt inaktiv und ein Fristende. Der Löschlauf nach der Frist entfernt die Daten und lässt ein Protokoll ohne Name, Anschrift und E-Mail.
- Auftragsverarbeiter und die Fristen liegen in der Administration. Die Liste und die Protokolle sieht jeder Mitarbeiter.

### 0.10 – 15. Dezember 2026

- Vorlagen unter Administration für Brief, Attest, Einverständnis und Rezept. Name und Text, Aktiv-Schalter, kein hartes Löschen. Platzhalter für Patient, Praxis, Datum und Zusatztext.
- Aus einer aktiven Vorlage entsteht ein PDF-Dokument am Patienten. Der ersetzte Text und die Datei bleiben gespeichert. Eine spätere Änderung der Vorlage lässt alte Dokumente unverändert.
- Ein Rezept ist ein Dokument der Art Rezept, aus einer Vorlage oder aus Titel und Text. Es steht in der Patientenakte und im Portal nur, wenn es freigegeben ist.
- Hochgeladene und erzeugte Dokumente folgen derselben Freigabe. Nicht freigegebene Dokumente erscheinen im Portal nicht.
- Anlegen und Ändern schreiben ein AuditEvent. Rechnungspositionsvorlagen, GebüH und Lagerverwaltung bleiben außen vor.

### 0.9 – 15. Dezember 2026

- Patienten haben kein Passwort. Die Anmeldung erfolgt mit einem sechsstelligen Einmalcode per E-Mail. Der Code gilt zehn Minuten und nur einmal. Fünf Fehlversuche sperren ihn. Die Antwort nennt nicht, ob ein Konto existiert.
- Die Einladung enthält einen einmaligen Link zur Bestätigung der E-Mail, sieben Tage gültig. Danach ist die Anmeldung nur per Code möglich. Ein Passwort-Reset für Patienten entfällt.
- Im Versand-Debugmodus liegt die Code-Mail unter `/_debug/` und geht nicht an die Patientenadresse.
- Der Anamnese-Link, die Portal-Sitzung und die Sicht auf Termine, Rechnungen und Dokumente bleiben. Die Mitarbeiter-Anmeldung mit Passwort bleibt.

### 0.8 – 15. Dezember 2026

- Ein Patient hat höchstens ein Portal-Konto, getrennt von den Mitarbeiterkonten. Die Anmeldung läuft über E-Mail und Passwort.
- Die Einladung enthält einen einmaligen Link zum Festlegen des Passworts, sieben Tage gültig. Ohne gültige E-Mail und bei einem inaktiven Patienten geht keine Mail hinaus. Eine erneute Einladung ersetzt nur einen noch nicht genutzten Link.
- Der Passwort-Reset gilt 15 Minuten und nur einmal. Die Antwort verrät nicht, ob ein Konto existiert. Ein abgelaufener Link wird abgelehnt.
- Das Portal zeigt nur eigene Termine, Rechnungen und freigegebene Dokumente. Rechnungen und Dokumente lassen sich herunterladen. Fremde Daten werden abgelehnt.
- Dokumente am Patienten: Titel und Datei (PDF, PNG oder JPEG, höchstens 15 MiB). Der Schalter gibt sie im Portal frei.
- Stammdaten, Sitzungsnotizen, Therapiepläne und Rechnungen bleiben im Portal nur lesbar, soweit sie dort überhaupt erscheinen. Der Anamnese-Link aus Abschnitt 3.2 bleibt.

### 0.7 – 15. Dezember 2026

- Rechnungen mit Praxis, Patient, Titel und Positionen. Administrator und Heilpraktiker stellen aus.
- Eine Position übernimmt Text und Dauer einer nicht abgerechneten Sitzung. Die Menge ist die Dauer in Minuten. Die Ausstellung markiert die Sitzung als abgerechnet. Eine zweite Übernahme wird abgelehnt.
- Heilbehandlungen sind umsatzsteuerfrei. MwSt. von 19 % ist je Position schaltbar und in der Administration sperrbar. Kleingewerbe nach § 19 UStG weist keine MwSt. aus.
- Die Ausstellung schreibt PDF und YAML und versendet die Mail mit Download-Link. Im Versand-Debugmodus entstehen Dateien statt einer Mail an den Patienten.
- Der Download sendet einen Code an die Rechnungs-E-Mail. Danach ist die PDF ladbar.
- Manuelle Zahlungserinnerungen mit den Status offen, gesendet und erledigt. Offene Rechnungen auf der Patientenseite zählen alle außer erledigt.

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
