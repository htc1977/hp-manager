import { HttpException, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/** Datenbankfehler, die der Aufrufer als „nicht erreichbar“ sieht. Fachfehler bleiben. */
export async function withDatabase<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof HttpException) throw error;
    if (
      error instanceof Prisma.PrismaClientInitializationError ||
      (error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === 'P1001' || error.code === 'P1017'))
    ) {
      throw new ServiceUnavailableException('Datenbank nicht erreichbar.');
    }
    throw error;
  }
}
