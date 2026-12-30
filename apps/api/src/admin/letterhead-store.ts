import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { LETTERHEAD_BYTE_LIMIT, type LetterheadPageChoice } from '@hp/shared';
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

const INVALID = 'Nur SVG oder PDF, höchstens 8 MB, ohne Skript.';
const DAMAGED = 'Das PDF ist beschädigt und kann nicht gelesen werden.';
const ENCRYPTED = 'Das PDF ist verschlüsselt. Bitte eine ungeschützte Fassung hochladen.';

export type LetterheadUploadEntry = { slot: LetterheadFileSlot; bytes: Buffer };

export function parseLetterheadPageChoice(value: unknown): LetterheadPageChoice | null {
  if (value === undefined || value === null || value === '' || value === 'first') return 'first';
  return value === 'both' ? 'both' : null;
}

/**
 * Prüft einen neuen Upload. Einseitige PDFs und SVGs bleiben unverändert.
 * Aus mehrseitigen PDFs entstehen einseitige PDFs mit erhaltenen Vektoren.
 */
export async function prepareLetterheadUpload(
  bytes: Buffer,
  slots: { selected: LetterheadFileSlot; first: LetterheadFileSlot; follow: LetterheadFileSlot },
  choice: LetterheadPageChoice,
): Promise<LetterheadUploadEntry[]> {
  const kind = classifyLetterhead(bytes);
  if (!kind) throw new Error(INVALID);
  if (kind === 'svg') return [{ slot: slots.selected, bytes }];
  let document: PDFDocument;
  let count: number;
  try {
    document = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    count = document.isEncrypted ? 0 : document.getPageCount();
  } catch {
    throw new Error(DAMAGED);
  }
  if (document.isEncrypted) throw new Error(ENCRYPTED);
  if (count < 1) throw new Error(DAMAGED);
  if (count === 1) return [{ slot: slots.selected, bytes }];
  try {
    const first = await singlePage(document, 0);
    if (choice === 'first') return [{ slot: slots.selected, bytes: first }];
    const follow = await singlePage(document, 1);
    return [
      { slot: slots.first, bytes: first },
      { slot: slots.follow, bytes: follow },
    ];
  } catch {
    throw new Error(DAMAGED);
  }
}

async function singlePage(source: PDFDocument, index: number): Promise<Buffer> {
  const target = await PDFDocument.create();
  const [page] = await target.copyPages(source, [index]);
  if (!page) throw new Error(DAMAGED);
  target.addPage(page);
  return Buffer.from(await target.save());
}

/**
 * Speichert vorbereitete Uploads gemeinsam. Scheitert ein Schritt oder `commit`,
 * wird der vorherige Stand aller betroffenen Seiten wiederhergestellt.
 */
export async function saveLetterheadUploads(
  dir: string,
  entries: LetterheadUploadEntry[],
  commit: () => Promise<unknown> = async () => undefined,
): Promise<void> {
  const before = await Promise.all(
    entries.map(async (entry) => ({
      slot: entry.slot,
      file: await readLetterheadFile(dir, entry.slot),
    })),
  );
  try {
    for (const entry of entries) await saveLetterhead(dir, entry.slot, entry.bytes);
    await commit();
  } catch (error) {
    for (const { slot, file } of before) {
      for (const extension of EXTENSIONS) {
        await rm(join(dir, `${slot}.${extension}`), { force: true });
      }
      if (file) await writeFile(join(dir, file.filename), file.bytes);
    }
    throw error;
  }
}
