import { mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { invoiceNumberFileSafe } from '@hp/shared';

/** PDF oder YAML. Im Versand-Debugmodus unter `{root}/_debug/{Jahr}/`. */
export function invoiceArchivePath(input: {
  root: string;
  debug: boolean;
  year: number;
  number: string;
  extension: 'pdf' | 'yaml';
}): string {
  if (!invoiceNumberFileSafe(input.number)) {
    throw new Error('Der Dateiname ist ungültig.');
  }
  const base = resolve(input.root);
  const dir = input.debug
    ? resolve(base, '_debug', String(input.year))
    : resolve(base, String(input.year));
  const target = resolve(dir, `${input.number}.${input.extension}`);
  if (target !== base && !target.startsWith(`${base}${sep}`)) {
    throw new Error('Der Dateiname liegt außerhalb des Archivs.');
  }
  return target;
}

export async function writeArchiveFile(path: string, data: Buffer | string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, data);
  try {
    await rename(temporary, path);
  } catch (error) {
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
}

export async function removeArchiveFiles(paths: string[]): Promise<void> {
  await Promise.all(paths.map((path) => unlink(path).catch(() => undefined)));
}
