import { copyFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const DEFAULT_TARGET = '/config/config.yaml';

export function resolveExamplePath(): string {
  const fromEnv = process.env.ONEX_CONFIG_EXAMPLE;
  const candidates = [
    fromEnv,
    '/opt/onex/config.example.yaml',
    resolve(process.cwd(), 'config/config.example.yaml'),
    resolve(process.cwd(), '../../config/config.example.yaml'),
  ].filter((value): value is string => Boolean(value));

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    'Beispielkonfiguration nicht gefunden. ONEX_CONFIG_EXAMPLE setzen oder config/config.example.yaml bereithalten.',
  );
}

/**
 * Liefert den Pfad der zu lesenden Konfiguration.
 * Liegt die Zieldatei nicht, das Verzeichnis aber schon (leeres Volume), wird die Beispielkonfiguration hineinkopiert.
 * Fehlt auch das Verzeichnis, bleibt die Beispielkonfiguration der Leseort und wird nicht angelegt.
 */
export function ensureConfigFile(target = process.env.ONEX_CONFIG_PATH ?? DEFAULT_TARGET): string {
  if (existsSync(target)) {
    return target;
  }

  const example = resolveExamplePath();
  const parent = dirname(target);
  if (!existsSync(parent)) {
    return example;
  }

  if (resolve(example) === resolve(target)) {
    return example;
  }

  try {
    copyFileSync(example, target);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'unbekannter Fehler';
    throw new Error(`Beispielkonfiguration konnte nicht nach ${target} kopiert werden: ${detail}`);
  }

  return target;
}
