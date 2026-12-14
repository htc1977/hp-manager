import type { PrismaClient } from '@prisma/client';

export type SeedReport = {
  inserted: string[];
  present: string[];
};

/**
 * Platzhalter für Praxisstammdaten und Grundeinstellungen.
 * Schreibt noch nichts. Sobald das Praxis-Modell existiert, legt diese Funktion
 * die Stammdaten an, wenn noch keine Praxis vorhanden ist. Vorhandene Zeilen bleiben.
 */
export async function seedDatabase(prisma: PrismaClient): Promise<SeedReport> {
  void prisma;
  return { inserted: [], present: [] };
}
