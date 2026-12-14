import { PrismaClient } from '@prisma/client';
import { loadConfig } from '../src/config/load-config';
import { databaseUrl } from '../src/prisma/database-url';
import { seedDatabase } from '../src/prisma/seed-database';

const config = loadConfig();
const prisma = new PrismaClient({ datasourceUrl: databaseUrl(config.database) });

seedDatabase(prisma)
  .then(async (report) => {
    console.log(`Seed angelegt: ${report.inserted.length ? report.inserted.join(', ') : 'keine'}`);
    console.log(
      `Seed bereits vorhanden: ${report.present.length ? report.present.join(', ') : 'keine'}`,
    );
    await prisma.$disconnect();
  })
  .catch(async (error: unknown) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
