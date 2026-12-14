import type { PrismaClient } from '@prisma/client';
import { ensureStaffRoles } from '../auth/user-rules';

export type SeedReport = {
  inserted: string[];
  present: string[];
};

/**
 * Legt die Praxis an, wenn noch keine existiert, und stellt die Staff-Rollen sicher.
 * Vorhandene Praxisdaten bleiben unverändert.
 */
export async function seedDatabase(prisma: PrismaClient): Promise<SeedReport> {
  const report: SeedReport = { inserted: [], present: [] };
  await ensureStaffRoles(prisma);
  report.inserted.push('roles');

  const practiceCount = await prisma.practice.count();
  if (practiceCount > 0) {
    report.present.push('practice');
    return report;
  }

  await prisma.practice.create({
    data: {
      name: 'Praxis',
    },
  });
  report.inserted.push('practice');
  return report;
}

export function shouldSeed(practiceCount: number): boolean {
  return practiceCount === 0;
}
