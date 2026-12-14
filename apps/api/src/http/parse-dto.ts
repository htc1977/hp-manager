import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { validationException } from './validation-errors';

/**
 * Prüft den Körper explizit gegen die Klasse.
 * tsx schreibt kein design:paramtypes, deshalb reicht die globale Pipe im Dev-Server nicht.
 */
export async function parseDto<T extends object>(cls: new () => T, value: unknown): Promise<T> {
  const instance = plainToInstance(cls, asRecord(value));
  const errors = await validate(instance, {
    whitelist: true,
    forbidNonWhitelisted: true,
    forbidUnknownValues: false,
  });
  if (errors.length > 0) throw validationException(errors);
  return instance;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}
