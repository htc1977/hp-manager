# Changelog

Anwendungsversionen folgen Semantic Versioning. Die erste produktive Version ist 1.0.0.

## Unreleased

- Monorepo-Grundgerüst: pnpm-Workspaces, NestJS-API, React/Vite, Shared-Package, Docker, Prisma/MariaDB.
- Laufzeitkonfiguration über `config/config.example.yaml` und `/config/config.yaml`.
- `GET /api/health` ohne Anmeldung und ohne Datenbank.
- Seed-Platzhalter: der Start spielt Migrationen ein und ruft den Seed auf, sobald die Datenbank erreichbar ist. Praxisstammdaten folgen mit dem Praxis-Modell.
