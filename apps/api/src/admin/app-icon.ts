import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ICON_BYTE_LIMIT } from '@hp/shared';
import { Resvg } from '@resvg/resvg-js';
import { svgContainsScript } from './svg-script';

export { ICON_BYTE_LIMIT };

export type IconKind = 'svg' | 'png' | 'jpeg' | 'webp';

const ORIGINAL: Record<IconKind, string> = {
  svg: 'icon-original.svg',
  png: 'icon-original.png',
  jpeg: 'icon-original.jpg',
  webp: 'icon-original.webp',
};

const SOURCE_FILE = 'icon-source';
const PNG_SIZES = [16, 32, 48, 180, 192, 512] as const;
const ICO_SIZES = [16, 32, 48] as const;

/** Öffentliche Dateinamen und die gespeicherte Ableitung. */
export const PUBLIC_ICON_FILES: Record<string, { file: string; type: string; svgOnly?: boolean }> =
  {
    'favicon.ico': { file: 'favicon.ico', type: 'image/x-icon' },
    'favicon.svg': { file: 'favicon.svg', type: 'image/svg+xml', svgOnly: true },
    'favicon-16.png': { file: 'icon-16.png', type: 'image/png' },
    'favicon-32.png': { file: 'icon-32.png', type: 'image/png' },
    'favicon-48.png': { file: 'icon-48.png', type: 'image/png' },
    'apple-touch-icon.png': { file: 'icon-180.png', type: 'image/png' },
    'icon-192.png': { file: 'icon-192.png', type: 'image/png' },
    'icon-512.png': { file: 'icon-512.png', type: 'image/png' },
  };

const DERIVED = ['favicon.ico', 'favicon.svg', ...PNG_SIZES.map((size) => `icon-${size}.png`)];

export type IconInfo = {
  kind: IconKind;
  version: string;
  fromLogo: boolean;
};

export type PublicIcon =
  | { status: 'file'; bytes: Buffer; type: string }
  | { status: 'absent' }
  | { status: 'suppress' }
  | { status: 'unknown' };

type Box = { width: number; height: number };

export function detectIcon(bytes: Buffer): IconKind | null {
  if (bytes.length === 0 || bytes.length > ICON_BYTE_LIMIT) return null;
  if (pngSize(bytes)) return 'png';
  if (jpegSize(bytes)) return 'jpeg';
  if (webpSize(bytes)) return 'webp';
  return detectSvg(bytes) ? 'svg' : null;
}

export async function readIconInfo(dir: string): Promise<IconInfo | null> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return null;
  }
  const source = await readIconSource(dir);
  if (source === 'upload') {
    const found = (Object.entries(ORIGINAL) as Array<[IconKind, string]>).find(([, name]) =>
      names.includes(name),
    );
    if (!found) return null;
    const info = await stat(join(dir, found[1]));
    return { kind: found[0], version: String(Math.round(info.mtimeMs)), fromLogo: false };
  }
  if (source === 'logo' && names.includes('icon-192.png')) {
    const info = await stat(join(dir, 'icon-192.png'));
    const kind = names.includes('favicon.svg') ? 'svg' : 'png';
    return { kind, version: String(Math.round(info.mtimeMs)), fromLogo: true };
  }
  return null;
}

export async function readPublicIcon(dir: string, publicName: string): Promise<PublicIcon> {
  const mapped = PUBLIC_ICON_FILES[publicName];
  if (!mapped) return { status: 'unknown' };
  const info = await readIconInfo(dir);
  if (!info) return { status: 'absent' };
  if (mapped.svgOnly && info.kind !== 'svg') return { status: 'suppress' };
  try {
    return { status: 'file', bytes: await readFile(join(dir, mapped.file)), type: mapped.type };
  } catch {
    return { status: 'absent' };
  }
}

/**
 * Speichert das Original und erzeugt die Ableitungen.
 * Ein vorhandenes Logo im selben Verzeichnis bleibt stehen.
 */
export async function writeAppIcon(dir: string, bytes: Buffer): Promise<IconKind> {
  const kind = detectIcon(bytes);
  if (!kind) {
    throw new Error(
      'Erlaubt sind quadratische SVG, PNG, JPEG und WebP bis 1 MB. Ein SVG darf kein Skript enthalten.',
    );
  }
  assertSquareSource(bytes, kind);
  const files = renderDerivatives(bytes, kind);
  if (kind === 'svg') files.set('favicon.svg', bytes);
  await mkdir(dir, { recursive: true });
  await removeGeneratedIcons(dir);
  await writeFile(join(dir, ORIGINAL[kind]), bytes);
  await writeFile(join(dir, SOURCE_FILE), 'upload');
  for (const [name, content] of files) {
    await writeFile(join(dir, name), content);
  }
  return kind;
}

/** Erzeugt die Icons aus dem Logo. Ein nicht quadratisches Logo wird in ein Quadrat gesetzt. */
export async function writeIconsFromLogo(
  dir: string,
  bytes: Buffer,
  kind: 'svg' | 'png' | 'webp',
): Promise<void> {
  const files = renderDerivatives(bytes, kind, true);
  if (kind === 'svg') files.set('favicon.svg', Buffer.from(squareSvgFromLogo(bytes, kind)));
  await mkdir(dir, { recursive: true });
  await removeGeneratedIcons(dir);
  await writeFile(join(dir, SOURCE_FILE), 'logo');
  for (const [name, content] of files) {
    await writeFile(join(dir, name), content);
  }
}

export async function removeAppIcon(dir: string): Promise<boolean> {
  const current = await readIconInfo(dir);
  await removeGeneratedIcons(dir);
  return current !== null && !current.fromLogo;
}

export async function removeGeneratedIcons(dir: string): Promise<void> {
  for (const name of Object.values(ORIGINAL)) {
    await rm(join(dir, name), { force: true });
  }
  for (const name of DERIVED) {
    await rm(join(dir, name), { force: true });
  }
  await rm(join(dir, SOURCE_FILE), { force: true });
}

export function appIconManifest(version: string, appTitle: string): string {
  const query = `?v=${encodeURIComponent(version)}`;
  const shortName = appTitle.trim().slice(0, 12) || 'hp';
  return JSON.stringify({
    name: appTitle,
    short_name: shortName,
    icons: [
      {
        src: `/api/branding/icon-file/icon-192.png${query}`,
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: `/api/branding/icon-file/icon-512.png${query}`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
    ],
    display: 'standalone',
  });
}

/** Ableitungen ohne das Original. Für die mitgelieferten Dateien unter public/. */
export function renderDerivatives(
  bytes: Buffer,
  kind: IconKind,
  fitSquare = false,
): Map<string, Buffer> {
  const pngs = new Map<number, Buffer>();
  for (const size of PNG_SIZES) pngs.set(size, renderPng(bytes, kind, size, fitSquare));
  const files = new Map<string, Buffer>();
  for (const [size, png] of pngs) files.set(`icon-${size}.png`, png);
  files.set(
    'favicon.ico',
    encodeIco(ICO_SIZES.map((size) => ({ size, png: pngs.get(size) ?? Buffer.alloc(0) }))),
  );
  return files;
}

function assertSquareSource(bytes: Buffer, kind: IconKind): void {
  const box =
    kind === 'png'
      ? pngSize(bytes)
      : kind === 'jpeg'
        ? jpegSize(bytes)
        : kind === 'webp'
          ? webpSize(bytes)
          : svgSize(bytes.toString('utf8'));
  if (kind !== 'svg' && !box) {
    throw new Error('Das Icon konnte nicht gelesen werden.');
  }
  if (box && !isSquare(box, kind === 'svg')) {
    throw new Error('Das Icon muss quadratisch sein.');
  }
}

function isSquare(box: Box, svg: boolean): boolean {
  if (box.width <= 0 || box.height <= 0) return false;
  if (!svg) return box.width === box.height;
  const ratio = box.width / box.height;
  return ratio > 0.99 && ratio < 1.01;
}

function renderPng(source: Buffer, kind: IconKind, size: number, fitSquare: boolean): Buffer {
  const svg =
    kind === 'svg'
      ? fitSquare
        ? Buffer.from(squareSvgFromLogo(source, kind))
        : source
      : Buffer.from(rasterSvg(source, kind, size, fitSquare));
  let png: Buffer;
  try {
    const resvg = new Resvg(svg, {
      fitTo: { mode: 'width', value: size },
      background: 'rgba(0,0,0,0)',
    });
    png = Buffer.from(resvg.render().asPng());
  } catch {
    throw new Error('Das Icon konnte nicht umgewandelt werden.');
  }
  const box = pngSize(png);
  if (!box || box.width !== size || box.height !== size) {
    throw new Error('Das Icon muss quadratisch sein.');
  }
  return png;
}

function rasterSvg(
  bytes: Buffer,
  kind: 'png' | 'jpeg' | 'webp',
  size: number,
  fitSquare: boolean,
): string {
  const mime = kind === 'png' ? 'image/png' : kind === 'jpeg' ? 'image/jpeg' : 'image/webp';
  const href = `data:${mime};base64,${bytes.toString('base64')}`;
  const box = kind === 'png' ? pngSize(bytes) : kind === 'jpeg' ? jpegSize(bytes) : webpSize(bytes);
  const width = box?.width ?? size;
  const height = box?.height ?? size;
  if (!fitSquare || width === height) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><image width="${size}" height="${size}" href="${href}" preserveAspectRatio="xMidYMid meet"/></svg>`;
  }
  const side = Math.max(width, height);
  const x = (side - width) / 2;
  const y = (side - height) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${side} ${side}"><image x="${x}" y="${y}" width="${width}" height="${height}" href="${href}" preserveAspectRatio="xMidYMid meet"/></svg>`;
}

function squareSvgFromLogo(bytes: Buffer, kind: 'svg' | 'png' | 'webp'): string {
  if (kind !== 'svg') return rasterSvg(bytes, kind, 512, true);
  const text = bytes.toString('utf8');
  const box = svgSize(text);
  if (!box || isSquare(box, true)) return text;
  const side = Math.max(box.width, box.height);
  const href = `data:image/svg+xml;base64,${bytes.toString('base64')}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${side} ${side}"><image width="${side}" height="${side}" href="${href}" preserveAspectRatio="xMidYMid meet"/></svg>`;
}

function encodeIco(images: Array<{ size: number; png: Buffer }>): Buffer {
  const count = images.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);
  let offset = 6 + count * 16;
  const entries: Buffer[] = [];
  for (const image of images) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(image.size >= 256 ? 0 : image.size, 0);
    entry.writeUInt8(image.size >= 256 ? 0 : image.size, 1);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(image.png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += image.png.length;
    entries.push(entry);
  }
  return Buffer.concat([header, ...entries, ...images.map((image) => image.png)]);
}

function detectSvg(bytes: Buffer): boolean {
  const text = bytes
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .trimStart();
  if (!text.startsWith('<')) return false;
  if (!/<svg[\s>/]/i.test(text)) return false;
  if (svgContainsScript(text)) return false;
  if (text.includes('<!ENTITY') || text.includes('<!DOCTYPE')) return false;
  return true;
}

function pngSize(bytes: Buffer): Box | null {
  if (bytes.length < 24) return null;
  if (
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47 ||
    bytes[4] !== 0x0d ||
    bytes[5] !== 0x0a ||
    bytes[6] !== 0x1a ||
    bytes[7] !== 0x0a
  ) {
    return null;
  }
  if (bytes.toString('ascii', 12, 16) !== 'IHDR') return null;
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (width === 0 || height === 0) return null;
  return { width, height };
}

function jpegSize(bytes: Buffer): Box | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 7 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    const marker = bytes[offset] ?? 0;
    offset += 1;
    if (marker === 0xd9 || marker === 0xda) return null;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 1 >= bytes.length) return null;
    const length = bytes.readUInt16BE(offset);
    if (length < 2 || offset + length > bytes.length) return null;
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      const height = bytes.readUInt16BE(offset + 3);
      const width = bytes.readUInt16BE(offset + 5);
      if (width === 0 || height === 0) return null;
      return { width, height };
    }
    offset += length;
  }
  return null;
}

function webpSize(bytes: Buffer): Box | null {
  if (bytes.length < 30) return null;
  if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP') {
    return null;
  }
  const format = bytes.toString('ascii', 12, 16);
  if (format === 'VP8X') {
    return { width: 1 + bytes.readUIntLE(24, 3), height: 1 + bytes.readUIntLE(27, 3) };
  }
  if (format === 'VP8 ' && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
    return {
      width: bytes.readUInt16LE(26) & 0x3fff,
      height: bytes.readUInt16LE(28) & 0x3fff,
    };
  }
  if (format === 'VP8L' && bytes[20] === 0x2f) {
    const bits = bytes.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  return null;
}

function svgSize(text: string): Box | null {
  const open = text.match(/<svg\b[^>]*>/i)?.[0] ?? '';
  const viewBox = open.match(
    /viewBox\s*=\s*["']\s*[-\d.]+\s+[-\d.]+\s+([-\d.]+)\s+([-\d.]+)\s*["']/i,
  );
  if (viewBox) {
    const width = Number(viewBox[1]);
    const height = Number(viewBox[2]);
    if (width > 0 && height > 0) return { width, height };
  }
  const width = svgLength(open, 'width');
  const height = svgLength(open, 'height');
  if (width !== null && height !== null) return { width, height };
  return null;
}

function svgLength(open: string, name: string): number | null {
  const match = open.match(new RegExp(`\\s${name}\\s*=\\s*["']([^"']+)["']`, 'i'));
  if (!match?.[1] || match[1].includes('%')) return null;
  const value = Number.parseFloat(match[1]);
  return Number.isFinite(value) && value > 0 ? value : null;
}

async function readIconSource(dir: string): Promise<'upload' | 'logo' | null> {
  try {
    const value = (await readFile(join(dir, SOURCE_FILE), 'utf8')).trim();
    if (value === 'upload' || value === 'logo') return value;
    return null;
  } catch {
    return null;
  }
}
