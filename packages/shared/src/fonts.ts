/** Schnitte einer hochgeladenen Schriftfamilie. Muster aus OIM. */

export const FONT_BYTE_LIMIT = 2 * 1024 * 1024;

export type PracticeFontStyle = 'regular' | 'bold' | 'italic' | 'boldItalic';

export type PracticeFontInfo = {
  id: number;
  label: string;
  family: string;
  style: PracticeFontStyle;
  weight: number;
  inUse: boolean;
  /** Name des Schnitts aus der Datei, etwa „Light Italic“. */
  faceName?: string;
};

export type FontFaceIds = {
  regularId: number | null;
  boldId: number | null;
  italicId: number | null;
  boldItalicId: number | null;
};

export type FontFamilyOption = {
  id: number;
  label: string;
  memberIds: number[];
};

export function fontStyleOf(value: string | null | undefined): PracticeFontStyle {
  if (value === 'bold' || value === 'italic' || value === 'boldItalic') return value;
  return 'regular';
}

export function fontStyleLabel(style: PracticeFontStyle): string {
  if (style === 'bold') return 'fett';
  if (style === 'italic') return 'kursiv';
  if (style === 'boldItalic') return 'fett kursiv';
  return 'normal';
}

/** Dateien derselben Familie. Die gewählte Id bestimmt die Familie. */
export function fontFaces(fonts: PracticeFontInfo[], fontId: number | null): FontFaceIds {
  const selected = fonts.find((font) => font.id === fontId) ?? null;
  if (!selected) {
    return { regularId: null, boldId: null, italicId: null, boldItalicId: null };
  }
  const key = familyKey(selected);
  const members = fonts.filter((font) => familyKey(font) === key);
  const pick = (style: PracticeFontStyle) => bestFace(members, style);
  return {
    regularId: pick('regular') ?? selected.id,
    boldId: pick('bold'),
    italicId: pick('italic'),
    boldItalicId: pick('boldItalic'),
  };
}

/**
 * Familie ohne Schnittwörter am Ende, damit „Onex Sans“ und „Onex Sans Bold“
 * zusammenbleiben, auch wenn die Datei den Schnitt in den Familiennamen schreibt.
 */
export function canonicalFontFamily(name: string): string {
  const trimmed = name.normalize('NFKC').replace(/\s+/g, ' ').trim();
  const token =
    'extra[\\s\\-_]*bold|ultra[\\s\\-_]*bold|semi[\\s\\-_]*bold|demi[\\s\\-_]*bold|demibold|semibold|bold|italic|oblique|regular|roman|normal|book|fett|kursiv|medium|light|thin|black|heavy|condensed|narrow';
  const pattern = new RegExp(`(?:^|[\\s\\-_]+)(?:${token})(?=$|[\\s\\-_])`, 'gi');
  let current = trimmed;
  for (let pass = 0; pass < 4; pass += 1) {
    const next = current
      .replace(pattern, ' ')
      .replace(/[\s\-_]+/g, ' ')
      .trim();
    if (next === current) break;
    current = next;
  }
  return current.length > 0 ? current : trimmed;
}

/** Eine Zeile je Schriftfamilie. Die Id ist die Normalschrift, sonst die gewählte Datei. */
export function fontFamilyOptions(fonts: PracticeFontInfo[]): FontFamilyOption[] {
  const options: FontFamilyOption[] = [];
  const seen = new Set<string>();
  for (const font of fonts) {
    const key = familyKey(font);
    if (seen.has(key)) continue;
    seen.add(key);
    const faces = fontFaces(fonts, font.id);
    const memberIds = fonts.filter((entry) => familyKey(entry) === key).map((entry) => entry.id);
    options.push({
      id: faces.regularId ?? font.id,
      label: canonicalFontFamily(font.family || font.label) || font.label,
      memberIds,
    });
  }
  return options;
}

export function fontFamilyInUse(
  fontId: number,
  fonts: PracticeFontInfo[],
  selectedFontId: number | null,
): boolean {
  if (selectedFontId === null) return false;
  const selected = fonts.find((font) => font.id === selectedFontId);
  const font = fonts.find((entry) => entry.id === fontId);
  if (!selected || !font) return false;
  return familyKey(selected) === familyKey(font);
}

/** Schnitte der aktiven Familie, die die PDF-Erzeugung tatsächlich nutzt. */
export function usedFontFaceIds(fonts: PracticeFontInfo[], fontId: number | null): Set<number> {
  return new Set(Object.values(fontFaces(fonts, fontId)).filter((id): id is number => id !== null));
}

function familyKey(font: PracticeFontInfo): string {
  return canonicalFontFamily(font.family || font.label).toLowerCase();
}

function bestFace(members: PracticeFontInfo[], style: PracticeFontStyle): number | null {
  const target = style === 'bold' || style === 'boldItalic' ? 700 : 400;
  const matches = members.filter((font) => font.style === style);
  if (matches.length === 0) return null;
  matches.sort((left, right) => {
    const distance = (font: PracticeFontInfo) => Math.abs(font.weight - target);
    const delta = distance(left) - distance(right);
    if (delta !== 0) return delta;
    return left.id - right.id;
  });
  return matches[0]?.id ?? null;
}
