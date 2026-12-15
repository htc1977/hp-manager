# Changelog

Anwendungsversionen folgen Semantic Versioning. Die erste produktive Version ist 1.0.0.

## 0.1.0 – 14. Dezember 2026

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
