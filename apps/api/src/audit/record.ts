import { Prisma } from '@prisma/client';

export type AuditScalar = string | boolean | null;

export function diffRecords(
  before: Record<string, AuditScalar>,
  after: Record<string, AuditScalar>,
): { before: Prisma.InputJsonObject; after: Prisma.InputJsonObject } | null {
  const left: Record<string, AuditScalar> = {};
  const right: Record<string, AuditScalar> = {};
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const key of keys) {
    if (before[key] !== after[key]) {
      left[key] = before[key] ?? null;
      right[key] = after[key] ?? null;
    }
  }
  if (Object.keys(right).length === 0) return null;
  return {
    before: left as Prisma.InputJsonObject,
    after: right as Prisma.InputJsonObject,
  };
}

export function toAuditChange(row: {
  id: number;
  actor: string;
  at: Date;
  before: Prisma.JsonValue;
  after: Prisma.JsonValue;
}): {
  id: number;
  actor: string;
  at: string;
  before: Record<string, AuditScalar> | null;
  after: Record<string, AuditScalar> | null;
} {
  return {
    id: row.id,
    actor: row.actor,
    at: row.at.toISOString(),
    before: jsonRecord(row.before),
    after: jsonRecord(row.after),
  };
}

function jsonRecord(value: Prisma.JsonValue): Record<string, AuditScalar> | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const record: Record<string, AuditScalar> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'string' || typeof entry === 'boolean' || entry === null) {
      record[key] = entry;
    }
  }
  return record;
}
