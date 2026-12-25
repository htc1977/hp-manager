import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { LETTERHEAD_BYTE_LIMIT } from '@hp/shared';
import { PDFDocument } from 'pdf-lib';
import { svgContainsScript } from './svg-script';

export { LETTERHEAD_BYTE_LIMIT };

export const LETTERHEAD_SLOTS = ['letterhead-first', 'letterhead-follow'] as const;
export type LetterheadSlot = (typeof LETTERHEAD_SLOTS)[number];
export type LetterheadFileSlot = string;

const EXTENSIONS = ['svg', 'pdf'] as const;
type LetterheadExtension = (typeof EXTENSIONS)[number];

export type LetterheadFile = { kind: 'svg'; svg: string } | { kind: 'pdf'; bytes: Buffer };

export type StoredLetterhead = {
  slot: LetterheadFileSlot;
  kind: LetterheadExtension;
  filename: string;
  bytes: number;
  version: string;
  path: string;
};

/** Unter dem Datenverzeichnis: `/data` ergibt `/data/letterheads`. */
export function letterheadDir(dataRoot: string): string {
  return dataSubdir(dataRoot, 'letterheads', 'Der Briefbogenpfad liegt außerhalb von /data.');
}

/** Unter dem Datenverzeichnis: `/data` ergibt `/data/document-letterheads`. */
export function documentLetterheadDir(dataRoot: string): string {
  return dataSubdir(
    dataRoot,
    'document-letterheads',
    'Der Briefpapierpfad liegt außerhalb von /data.',
  );
}

export function documentLetterheadSlot(kind: string, page: 'first' | 'follow'): LetterheadFileSlot {
  return `${kind}-${page}`;
}

function dataSubdir(dataRoot: string, name: string, outside: string): string {
  const parent = resolve(dataRoot);
  const dir = resolve(parent, name);
  if (dir !== parent && !dir.startsWith(parent + sep)) {
    throw new Error(outside);
  }
  return dir;
}

export function parseLetterheadSlot(value: string): LetterheadSlot | null {
  if (value === 'first' || value === 'letterhead-first') return 'letterhead-first';
  if (value === 'follow' || value === 'letterhead-follow') return 'letterhead-follow';
  return null;
}

export function classifyLetterhead(bytes: Buffer): LetterheadExtension | null {
  if (bytes.length === 0 || bytes.length > LETTERHEAD_BYTE_LIMIT) return null;
  if (bytes.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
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

export async function letterheadReadable(
  bytes: Buffer,
  kind: LetterheadExtension,
): Promise<boolean> {
  if (kind === 'svg') return classifyLetterhead(bytes) === 'svg';
  try {
    const document = await PDFDocument.load(bytes, { ignoreEncryption: true });
    return document.getPageCount() > 0;
  } catch {
    return false;
  }
}

export async function listLetterheads(
  dir: string,
  slots: readonly LetterheadFileSlot[] = LETTERHEAD_SLOTS,
): Promise<StoredLetterhead[]> {
  const found: StoredLetterhead[] = [];
  for (const slot of slots) {
    const stored = await findLetterhead(dir, slot);
    if (stored) found.push(stored);
  }
  return found;
}

export async function readLetterhead(
  dir: string,
  slot: LetterheadFileSlot,
): Promise<LetterheadFile | null> {
  const found = await findLetterhead(dir, slot);
  if (!found) return null;
  const bytes = await readFile(found.path);
  if (found.kind === 'svg') return { kind: 'svg', svg: bytes.toString('utf8') };
  return { kind: 'pdf', bytes };
}

export async function readLetterheadFile(
  dir: string,
  slot: LetterheadFileSlot,
): Promise<{ filename: string; kind: LetterheadExtension; bytes: Buffer; version: string } | null> {
  const found = await findLetterhead(dir, slot);
  if (!found) return null;
  return {
    filename: found.filename,
    kind: found.kind,
    bytes: await readFile(found.path),
    version: found.version,
  };
}

export async function saveLetterhead(
  dir: string,
  slot: LetterheadFileSlot,
  bytes: Buffer,
): Promise<StoredLetterhead> {
  const extension = classifyLetterhead(bytes);
  if (!extension || !(await letterheadReadable(bytes, extension))) {
    throw new Error('Nur SVG oder PDF, höchstens 8 MB, ohne Skript.');
  }
  await mkdir(dir, { recursive: true });
  const filename = `${slot}.${extension}`;
  const target = join(dir, filename);
  await writeFile(target, bytes);
  for (const other of EXTENSIONS) {
    if (other === extension) continue;
    await rm(join(dir, `${slot}.${other}`), { force: true });
  }
  const stored = await findLetterhead(dir, slot);
  if (!stored) throw new Error('Der Briefbogen konnte nicht gespeichert werden.');
  return stored;
}

export async function removeLetterhead(dir: string, slot: LetterheadFileSlot): Promise<boolean> {
  const current = await findLetterhead(dir, slot);
  if (!current) return false;
  await rm(current.path, { force: true });
  return true;
}

async function findLetterhead(
  dir: string,
  slot: LetterheadFileSlot,
): Promise<StoredLetterhead | null> {
  if (!existsSync(dir)) return null;
  const names = await readdir(dir);
  for (const extension of EXTENSIONS) {
    const filename = `${slot}.${extension}`;
    if (!names.includes(filename)) continue;
    const path = join(dir, filename);
    const info = await stat(path);
    if (!info.isFile()) continue;
    return {
      slot,
      kind: extension,
      filename,
      bytes: info.size,
      version: String(Math.round(info.mtimeMs)),
      path,
    };
  }
  return null;
}
