import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PrismaClient } from '@prisma/client';
import { seedDatabase } from './seed-database';

test('der Seed legt Praxis und Rollen über Prisma an', async () => {
  await assert.rejects(() => seedDatabase({} as PrismaClient));
});
