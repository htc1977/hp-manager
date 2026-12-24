# Changelog

Anwendungsversionen folgen Semantic Versioning. Die erste produktive Version ist 1.0.0.

## 0.1.0 – 14. Dezember 2026

- Terminanlage von der Patientenseite wählt den Patienten vor. Eine Wochenansicht mit Kalenderwoche zeigt bestehende Termine, setzt den Beginn per Klick und hebt Überschneidungen hervor. Das Formular bleibt ohne Kalender nutzbar.
- Rechnungslayout unter Administration: Briefbogen der ersten Seite und der Folgeseiten als PDF oder SVG, einstellbare Maße und Live-Vorschau. Die nächste Rechnung verwendet den gespeicherten Stand.
- Praxis-Logo, App-Icon und Anwendungsname unter Administration. Das Logo erscheint in Sidebar, Login und auf der Rechnung. Aus Logo oder quadratischem Bild entstehen Favicon und App-Icons.
- Übersicht mit Umsatz, offenen Rechnungen, Auslastung und häufigen Behandlungen. Die Grafiken filtern nach Kalenderjahr.
- Einwilligungen mit Version und Zeitpunkt. Zugriffe auf die Patientenakte stehen im Audit neben den Änderungen.
- Löschvormerkung und Löschlauf nach Frist. Das Protokoll bleibt, Name und Anschrift nicht. Auftragsverarbeiter unter Datenschutz.
- Assistent ohne Rechnungsausstellung, Benutzerverwaltung und Löschung. Heilpraktiker mit vollen fachlichen Rechten, Administration nur für den Administrator.
- Vorlagen unter Administration für Briefe, Atteste, Einverständnisse und Rezepte. Aus einer Vorlage entsteht ein PDF am Patienten. Eine geänderte Vorlage gilt nur für neue Dokumente.
- Rezepte mit PDF, in der Patientenakte und im Portal, sobald sie freigegeben sind.
- Dokumente lassen sich hochladen oder aus einer Vorlage erzeugen. Im Portal bleiben nur freigegebene sichtbar und herunterladbar.
- Patientenportal: Anmeldung nur noch mit Einmalcode per E-Mail. Die Einladung bestätigt die Adresse, ein Passwort gibt es nicht. Der Code gilt zehn Minuten und nur einmal. Im Versand-Debugmodus bleibt die Code-Mail in der Ablage.
- Patientenportal mit eigenem Login, getrennt von den Mitarbeiterkonten. Einladung per E-Mail. Eigene Termine, Rechnungen und freigegebene Dokumente.
- Im Portal sieht der Patient nur eigene Termine, Rechnungen und freigegebene Dokumente und kann Rechnungen und Dokumente herunterladen.
- Dokumente am Patienten mit Titel, Datei und Schalter für die Portal-Freigabe.
- Monorepo-Grundgerüst: pnpm-Workspaces, NestJS-API, React/Vite, Shared-Package, Docker, Prisma/MariaDB.
- Laufzeitkonfiguration über `config/config.example.yaml` und `/config/config.yaml`.
- `GET /api/health` ohne Anmeldung und ohne Datenbank.
- Staff-Anmeldung mit serverseitiger Session (HttpOnly-Cookie, Pfad `/api`, SameSite=Lax).
- Passwort-Reset per E-Mail, Token 15 Minuten, einmalig gültig.
- Benutzerverwaltung unter Administration. Der letzte Administrator bleibt.
- Grundlayout mit einklappbarer Sidebar. Der Zustand bleibt im Browser.
- Anwendungsversion unter der Abmelden-Schaltfläche.
- Schieberegler speichern boolesche Werte sofort.
- Patienten anlegen, ändern, aktivieren und deaktivieren. Hartes Löschen gibt es nicht.
- Patientenliste mit Filter „nur aktive“, Suche und 30 Zeilen je Seite.
- Detailseite mit Stammdaten, Aktiv-Schalter und Kennzahlen-Platzhaltern.
- Jede Patientenänderung schreibt ein AuditEvent mit Akteur und Zeitpunkt.
- Die Auswahl für neue Termine und Rechnungen enthält nur aktive Patienten.
- Technische Kennung, Pakete und Pfade heißen `hp`. Der Anzeigename ist Praxisverwaltung.
- Sitzungsnotizen mit Datum, Dauer oder Start- und Endzeit und Markdown-Inhalt.
- Status nicht abgerechnet oder abgerechnet. Neue Sitzungen sind nicht abgerechnet.
- Liste der Sitzungen auf der Patientendetailseite, neueste zuerst. Die Kennzahl letzte Sitzung zeigt das Datum.
- Übersicht nicht abgerechneter Sitzungen mit Filter nach Zeitraum, Patient und Status.
- Anlegen, Ändern, Statuswechsel und Löschen einer Sitzung schreiben ein AuditEvent.
- Termine anlegen und ändern. Der nächste Termin auf der Patientenseite zeigt den frühesten relevanten Beginn.
- CalDAV-Zugang in der Administration. Das Passwort liegt verschlüsselt, die Oberfläche zeigt es nicht.
- Abgleich über die UID, manuell oder alle 15 Minuten. Externe Verschiebung und Löschung erzeugen eine Aufgabe und warten auf Übernehmen, Ablehnen, Anpassen, Reaktivieren oder Kenntnisnahme.
- Ein zweiter Abgleich erzeugt keine doppelten Termine oder Aufgaben. Jeder Lauf schreibt ein Protokoll.
- Anamnese-Vorlagen unter Administration mit Feldern vom Typ Text, Auswahl, Datum und Mehrfachauswahl. Vorlagen lassen sich aktivieren und deaktivieren.
- Anamnesen ausfüllen und ändern. Die Patientenseite zeigt sie neueste zuerst. Eine deaktivierte Vorlage ist für neue Anamnesen nicht wählbar.
- Therapiepläne anlegen, ändern und einem Patienten zuordnen. Die Patientenseite zeigt sie neueste zuerst.
- Anlegen und Ändern von Vorlagen, Anamnesen und Therapieplänen schreiben ein AuditEvent.
- Anamnese-Bögen können einem Patienten zugewiesen werden. Die E-Mail enthält einen einmaligen Link zur Portal-Anmeldung. Ohne gültige Adresse wird nichts zugewiesen und nichts versendet.
- Im Portal füllt der Patient den Bogen auf schmalen Displays aus. Antworten werden sofort gespeichert. „Anamnese beendet“ legt eine Version mit Zeitstempel an.
- Mitarbeiter sehen an der Anamnese die Versionen und die Änderungen zwischen zwei Versionen.
- Das Suchfeld „Patienten suchen“ in den Termin- und Sitzungslisten steht auf einer Höhe mit den benachbarten Feldern.
- Rechnungen mit Praxis, Patient, Titel und Positionen. Positionen entstehen manuell oder aus nicht abgerechneten Sitzungen. Die Menge ist die Dauer in Minuten. Übernommene Sitzungen werden abgerechnet. Eine zweite Übernahme wird abgelehnt.
- Heilbehandlungen ohne MwSt. Einzelne Positionen können 19 % ausweisen. Kleingewerbe und der Positionsschalter liegen in der Administration.
- Ausstellung schreibt PDF und YAML und versendet die Mail. Der Versand-Debugmodus legt Mail, PDF und YAML ab und schreibt nicht an die Patientenadresse.
- Sicherer Download: der Link sendet einen Code an die Rechnungs-E-Mail, danach ist die PDF ladbar. Das gilt auch im Debugmodus.
- Manuelle Zahlungserinnerung setzt den Status auf gesendet. Erledigt nimmt die Rechnung aus den offenen Rechnungen des Patienten.
- GiroCode, wenn Bankverbindung und Betrag vorliegen. ZUGFeRD lässt sich in der Administration einschalten.
