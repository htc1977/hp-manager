import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Prisma } from '@prisma/client';
import { isDatabaseUnreachable, shouldSeed } from './prepare-database';

test('Seed läuft nur ohne vorhandene Praxis', () => {
  assert.equal(shouldSeed(0), true);
  assert.equal(shouldSeed(1), false);
});

test('nur Verbindungsfehler gelten als unerreichbare Datenbank', () => {
  assert.equal(isDatabaseUnreachable(new Error('fachlich')), false);
  assert.equal(
    isDatabaseUnreachable(new Prisma.PrismaClientInitializationError('down', '0.0.0')),
    true,
  );
  assert.equal(
    isDatabaseUnreachable(
      new Prisma.PrismaClientKnownRequestError('closed', {
        code: 'P1017',
        clientVersion: '0.0.0',
      }),
    ),
    true,
  );
  assert.equal(
    isDatabaseUnreachable(
      new Prisma.PrismaClientKnownRequestError('constraint', {
        code: 'P2002',
        clientVersion: '0.0.0',
      }),
    ),
    false,
  );
});
