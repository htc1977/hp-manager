import { PrismaClient } from '@prisma/client';
import { loadConfig } from '../src/config/load-config';
import { databaseUrl } from '../src/prisma/database-url';
import { seedDatabase } from '../src/prisma/seed-database';

const config = loadConfig();
const prisma = new PrismaClient({ datasourceUrl: databaseUrl(config.database) });

seedDatabase(prisma)
  .then((report) => {
    console.log(`Seed: ${report.inserted.join(', ') || 'nichts neu'}`);
  })
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Seed fehlgeschlagen';
    console.error(message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
