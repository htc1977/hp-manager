import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { Prisma, PrismaClient } from '@prisma/client';
import { PENDING_DELETION } from './privacy-rules';

export async function requireOpenPatient(
  db: Prisma.TransactionClient | PrismaClient,
  patientId: number,
): Promise<void> {
  const patient = await db.patient.findUnique({
    where: { id: patientId },
    select: { id: true, deletionRequestedAt: true },
  });
  if (!patient) throw new NotFoundException('Patient nicht gefunden.');
  assertPatientOpen(patient);
}

export function assertPatientOpen(patient: { deletionRequestedAt: Date | null }): void {
  if (patient.deletionRequestedAt) throw new UnprocessableEntityException(PENDING_DELETION);
}
