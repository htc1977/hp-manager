import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { Prisma, PrismaClient } from '@prisma/client';
import { loadConfig } from '../config/load-config';
import { databaseUrl } from './database-url';
import { seedDatabase } from './seed-database';

const fromHere = createRequire(__filename);

/** Stammdaten nur, solange noch keine Praxis existiert. */
export function shouldSeed(practiceCount: number): boolean {
  return practiceCount === 0;
}

/** Verbindungsfehler. Ein fachlicher Prisma-Fehler zählt nicht dazu. */
export function isDatabaseUnreachable(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientInitializationError) return true;
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === 'P1001' || error.code === 'P1017';
  }
  return false;
}

export function prismaSchemaPath(): string {
  const candidates = [
    join(process.cwd(), 'prisma/schema.prisma'),
    resolve(dirname(__filename), '../../prisma/schema.prisma'),
  ];
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) {
    throw new Error(`Prisma-Schema nicht gefunden. Erwartet unter ${candidates.join(' oder ')}.`);
  }
  return found;
}

/**
 * Spielt ausstehende Migrationen ein und ruft den Seed auf, wenn noch keine Praxis existiert.
 * Die Zugangsdaten kommen aus der Konfiguration. Eine gesetzte DATABASE_URL ist nicht nötig.
 * Ist die Datenbank nicht erreichbar, läuft der Prozess trotzdem weiter.
 */
export async function prepareDatabase(): Promise<void> {
  const config = loadConfig();
  const url = databaseUrl(config.database);
  const prisma = new PrismaClient({ datasourceUrl: url });
  try {
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch (error) {
      if (isDatabaseUnreachable(error)) {
        console.warn(
          'Datenbank nicht erreichbar. Schema und Seed werden übersprungen. Der Prozess startet trotzdem.',
        );
        return;
      }
      throw error;
    }

    const schema = prismaSchemaPath();
    const cli = fromHere.resolve('prisma/build/index.js');
    const result = spawnSync(process.execPath, [cli, 'migrate', 'deploy', '--schema', schema], {
      env: { ...process.env, DATABASE_URL: url },
      stdio: 'inherit',
    });
    if (result.error || result.status !== 0) {
      throw new Error('prisma migrate deploy ist fehlgeschlagen.');
    }

    // Das Praxis-Modell fehlt noch. Der Zähler bleibt 0, der Seed schreibt nichts.
    const practiceCount = 0;
    if (!shouldSeed(practiceCount)) {
      console.log('Praxis vorhanden, Seed übersprungen.');
      return;
    }
    const report = await seedDatabase(prisma);
    console.log(
      `Seed-Platzhalter: angelegt ${report.inserted.length ? report.inserted.join(', ') : 'keine'}`,
    );
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
