import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PrismaClient } from '@prisma/client';
import { seedDatabase } from './seed-database';

test('der Seed-Platzhalter legt keine Zeilen an', async () => {
  const report = await seedDatabase({} as PrismaClient);
  assert.deepEqual(report, { inserted: [], present: [] });
});
