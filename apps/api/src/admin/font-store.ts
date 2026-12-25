import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';

/** Unter dem Datenverzeichnis: `/data` ergibt `/data/fonts`. */
export function fontDir(dataRoot: string): string {
  const parent = resolve(dataRoot);
  const dir = resolve(parent, 'fonts');
  if (dir !== parent && !dir.startsWith(parent + sep)) {
    throw new Error('Der Schriftpfad liegt außerhalb von /data.');
  }
  return dir;
}

export function fontFilePath(dataRoot: string, filename: string): string {
  if (!/^[0-9]+\.(ttf|otf)$/.test(filename)) {
    throw new Error('Der Dateiname der Schrift ist ungültig.');
  }
  return join(fontDir(dataRoot), filename);
}

export async function saveFontFile(
  dataRoot: string,
  filename: string,
  bytes: Buffer,
): Promise<void> {
  const dir = fontDir(dataRoot);
  await mkdir(dir, { recursive: true });
  await writeFile(fontFilePath(dataRoot, filename), bytes);
}

export async function readFontFile(dataRoot: string, filename: string): Promise<Buffer> {
  return readFile(fontFilePath(dataRoot, filename));
}

export async function removeFontFile(dataRoot: string, filename: string): Promise<void> {
  await rm(fontFilePath(dataRoot, filename), { force: true });
}
