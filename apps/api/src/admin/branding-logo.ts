import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { LOGO_BYTE_LIMIT } from '@hp/shared';
import { svgContainsScript } from './svg-script';

export { LOGO_BYTE_LIMIT };

const LOGO_FILES = ['logo.svg', 'logo.png', 'logo.webp'] as const;

export type LogoKind = 'svg' | 'png' | 'webp';

const MIME: Record<LogoKind, string> = {
  svg: 'image/svg+xml',
  png: 'image/png',
  webp: 'image/webp',
};

export function logoMime(kind: LogoKind): string {
  return MIME[kind];
}

/** Unter dem Datenverzeichnis: `/data` ergibt `/data/branding`. */
export function brandingDir(dataRoot: string): string {
  const parent = resolve(dataRoot);
  const dir = resolve(parent, 'branding');
  if (dir !== parent && !dir.startsWith(parent + sep)) {
    throw new Error('Der Logopfad liegt außerhalb von /data.');
  }
  return dir;
}

export function detectLogo(bytes: Buffer): LogoKind | null {
  if (bytes.length === 0 || bytes.length > LOGO_BYTE_LIMIT) return null;
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png';
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
    bytes.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return detectSvg(bytes);
}

function detectSvg(bytes: Buffer): 'svg' | null {
  const text = bytes
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .trimStart();
  if (!text.startsWith('<')) return null;
  if (!/<svg[\s>/]/i.test(text)) return null;
  if (svgContainsScript(text)) return null;
  if (text.includes('<!ENTITY') || text.includes('<!DOCTYPE')) return null;
  return 'svg';
}

export type StoredLogo = {
  kind: LogoKind;
  filename: string;
  version: string;
  bytes: Buffer;
};

export async function readStoredLogo(dir: string): Promise<StoredLogo | null> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return null;
  }
  const filename = LOGO_FILES.find((name) => names.includes(name));
  if (!filename) return null;
  const kind = filename.slice(filename.lastIndexOf('.') + 1) as LogoKind;
  const path = join(dir, filename);
  const [bytes, info] = await Promise.all([readFile(path), stat(path)]);
  return { kind, filename, version: String(Math.round(info.mtimeMs)), bytes };
}

export async function writeStoredLogo(dir: string, bytes: Buffer): Promise<LogoKind> {
  const kind = detectLogo(bytes);
  if (!kind) {
    throw new Error('Erlaubt sind SVG, PNG und WebP bis 1 MB, ohne Skript.');
  }
  await mkdir(dir, { recursive: true });
  for (const name of LOGO_FILES) {
    await rm(join(dir, name), { force: true });
  }
  await writeFile(join(dir, `logo.${kind}`), bytes);
  return kind;
}

export async function removeStoredLogo(dir: string): Promise<boolean> {
  const current = await readStoredLogo(dir);
  if (!current) return false;
  await rm(join(dir, current.filename), { force: true });
  return true;
}
