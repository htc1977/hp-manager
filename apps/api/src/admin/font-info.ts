import {
  canonicalFontFamily,
  fontStyleOf,
  type PracticeFontInfo,
  type PracticeFontStyle,
} from '@hp/shared';

export type ParsedFontFace = {
  family: string;
  style: PracticeFontStyle;
  weight: number;
  faceName: string;
};

/**
 * Liest Familie, Schnitt und Gewicht aus der `name`-, `head`- und `OS/2`-Tabelle
 * einer TTF- oder OTF-Datei. Eine Sammlung (TTC) wird nicht gelesen.
 */
export function parseFontFace(bytes: Buffer): ParsedFontFace | null {
  if (bytes.length < 12) return null;
  const tag = bytes.subarray(0, 4).toString('latin1');
  const ttf =
    tag === 'OTTO' ||
    tag === 'true' ||
    tag === 'typ1' ||
    (bytes[0] === 0 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0);
  if (!ttf) return null;
  const numTables = bytes.readUInt16BE(4);
  let nameOffset = -1;
  let nameLength = 0;
  let headOffset = -1;
  let os2Offset = -1;
  for (let index = 0; index < numTables; index += 1) {
    const record = 12 + index * 16;
    if (record + 16 > bytes.length) return null;
    const name = bytes.toString('latin1', record, record + 4);
    const offset = bytes.readUInt32BE(record + 8);
    const length = bytes.readUInt32BE(record + 12);
    if (offset + length > bytes.length) continue;
    if (name === 'name') {
      nameOffset = offset;
      nameLength = length;
    }
    if (name === 'head') headOffset = offset;
    if (name === 'OS/2') os2Offset = offset;
  }
  if (nameOffset < 0) return null;
  const names = readNameTable(bytes.subarray(nameOffset, nameOffset + nameLength));
  const rawFamily = cleanName(names.get(16) || names.get(1) || '');
  if (!rawFamily) return null;
  const subfamily = names.get(17) || names.get(2) || '';
  let macStyle = 0;
  if (headOffset >= 0 && headOffset + 46 <= bytes.length) {
    macStyle = bytes.readUInt16BE(headOffset + 44);
  }
  let style = styleOf(subfamily, macStyle);
  if (style === 'regular') {
    const fromFamily = styleOf(rawFamily, 0);
    if (fromFamily !== 'regular') style = fromFamily;
  }
  const weight = readWeight(bytes, os2Offset, subfamily, style);
  const family = canonicalFontFamily(rawFamily);
  return { family, style, weight, faceName: faceNameOf(rawFamily, family, cleanName(subfamily)) };
}

/** Steht der Schnitt im Familiennamen („Lato Light“ / „Regular“), gehört er zum Schnittnamen. */
function faceNameOf(rawFamily: string, family: string, subfamily: string): string {
  const known = new Set(family.toLowerCase().split(/[\s\-_]+/));
  const extra = rawFamily.split(/[\s_]+/).filter((word) => word && !known.has(word.toLowerCase()));
  if (rawFamily === family || extra.length === 0) return subfamily;
  const rest = /^(regular|normal|roman|book)?$/i.test(subfamily) ? [] : [subfamily];
  return cleanName([...extra, ...rest].join(' '));
}

export function fontInfoOf(row: {
  id: number;
  label: string;
  family: string;
  style: string;
  weight: number;
  inUse: boolean;
}): PracticeFontInfo {
  return {
    id: row.id,
    label: row.label,
    family: row.family,
    style: fontStyleOf(row.style),
    weight: row.weight,
    inUse: row.inUse,
  };
}

function readNameTable(table: Buffer): Map<number, string> {
  const names = new Map<number, string>();
  if (table.length < 6) return names;
  const count = table.readUInt16BE(2);
  const stringOffset = table.readUInt16BE(4);
  const ranked = new Map<number, { rank: number; text: string }>();
  for (let index = 0; index < count; index += 1) {
    const record = 6 + index * 12;
    if (record + 12 > table.length) break;
    const platform = table.readUInt16BE(record);
    const encoding = table.readUInt16BE(record + 2);
    const language = table.readUInt16BE(record + 4);
    const nameId = table.readUInt16BE(record + 6);
    const length = table.readUInt16BE(record + 8);
    const offset = table.readUInt16BE(record + 10);
    const start = stringOffset + offset;
    if (start + length > table.length) continue;
    const text = decodeName(table.subarray(start, start + length), platform, encoding);
    if (!text) continue;
    const rank = nameRank(platform, encoding, language);
    const current = ranked.get(nameId);
    if (!current || rank > current.rank) ranked.set(nameId, { rank, text });
  }
  for (const [id, entry] of ranked) names.set(id, entry.text);
  return names;
}

function decodeName(bytes: Buffer, platform: number, encoding: number): string {
  const unicode = platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10));
  if (unicode) {
    let text = '';
    for (let index = 0; index + 1 < bytes.length; index += 2) {
      const code = bytes.readUInt16BE(index);
      if (code === 0) continue;
      text += String.fromCodePoint(code);
    }
    return text.trim();
  }
  return bytes.toString('latin1').split('\u0000').join('').trim();
}

function nameRank(platform: number, encoding: number, language: number): number {
  let rank = 0;
  if (platform === 3 && encoding === 1) rank += 40;
  else if (platform === 0) rank += 30;
  else if (platform === 1) rank += 10;
  if (language === 0x0407 || language === 0) rank += 5;
  else if (language === 0x0409) rank += 4;
  return rank;
}

function styleOf(value: string, macStyle: number): PracticeFontStyle {
  const text = value.toLowerCase();
  const italic = hasToken(text, ['italic', 'oblique', 'kursiv']) || (macStyle & 0b10) !== 0;
  const bold =
    hasToken(text, [
      'bold',
      'black',
      'heavy',
      'semibold',
      'semi-bold',
      'demibold',
      'demi-bold',
      'fett',
    ]) || (macStyle & 0b1) !== 0;
  if (bold && italic) return 'boldItalic';
  if (bold) return 'bold';
  if (italic) return 'italic';
  return 'regular';
}

function hasToken(text: string, words: string[]): boolean {
  return words.some((word) => new RegExp(`(?:^|[^a-z])${word}(?![a-z])`).test(text));
}

function readWeight(
  bytes: Buffer,
  os2Offset: number,
  subfamily: string,
  style: PracticeFontStyle,
): number {
  if (os2Offset >= 0 && os2Offset + 6 <= bytes.length) {
    const weight = bytes.readUInt16BE(os2Offset + 4);
    if (weight >= 1 && weight <= 1000) return weight;
  }
  return weightFromName(subfamily, style);
}

function weightFromName(subfamily: string, style: PracticeFontStyle): number {
  const text = subfamily.toLowerCase();
  if (hasToken(text, ['black', 'heavy'])) return 900;
  if (hasToken(text, ['extrabold', 'extra-bold', 'ultrabold'])) return 800;
  if (hasToken(text, ['semibold', 'semi-bold', 'demibold', 'demi-bold'])) return 600;
  if (hasToken(text, ['medium'])) return 500;
  if (hasToken(text, ['extralight', 'extra-light'])) return 200;
  if (hasToken(text, ['light', 'thin'])) return 300;
  if (style === 'bold' || style === 'boldItalic') return 700;
  return 400;
}

function cleanName(value: string): string {
  return [...value.replace(/\s+/g, ' ').trim()].slice(0, 80).join('');
}

export function fontExtension(bytes: Buffer): 'ttf' | 'otf' | null {
  if (bytes.length < 4) return null;
  const tag = bytes.subarray(0, 4).toString('latin1');
  if (tag === 'OTTO') return 'otf';
  if (tag === 'true' || tag === 'typ1') return 'ttf';
  if (bytes[0] === 0 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0) return 'ttf';
  return null;
}

export function fontLabel(originalName: string): string {
  const base = originalName.split(/[/\\]/).pop() ?? '';
  const withoutExt = base.replace(/\.(ttf|otf)$/i, '');
  const cleaned = withoutExt.replace(/[^\p{L}\p{N} ._()-]+/gu, '').trim();
  const label = cleaned.length > 0 ? cleaned : 'Schrift';
  return [...label].slice(0, 80).join('');
}
