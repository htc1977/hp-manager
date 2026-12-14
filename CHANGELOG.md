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
