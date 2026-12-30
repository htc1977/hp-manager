export const APP_TITLE_MAX = 80;
export const LOGO_BYTE_LIMIT = 1024 * 1024;
export const ICON_BYTE_LIMIT = 1024 * 1024;

export const DEFAULT_BRANDING_COLORS = {
  paper: '#f6f3ee',
  card: '#fffcf8',
  ink: '#1c1915',
  accent: '#8a5a2a',
  line: '#e4dcd0',
  chartRevenue: '#8a5a2a',
  chartUtil: '#2f6b4f',
  chartTreatment: '#8a5a2a',
  weekEvent: '#efe4d4',
  weekExternal: '#d6e4f0',
  danger: '#8d3b32',
  input: '#ffffff',
  secondary: '#ebe3d7',
} as const;

export type BrandingColors = {
  paper: string;
  card: string;
  ink: string;
  accent: string;
  line: string;
  chartRevenue: string;
  chartUtil: string;
  chartTreatment: string;
  weekEvent: string;
  weekExternal: string;
  danger: string;
  input: string;
  secondary: string;
};

export function isHexColor(value: string): boolean {
  return /^#[0-9A-Fa-f]{6}$/.test(value.trim());
}

export function brandingColorError(colors: BrandingColors): string | null {
  for (const [key, value] of Object.entries(colors)) {
    if (!isHexColor(value)) return `Die Farbe ${key} ist ungültig.`;
  }
  return null;
}

export function contrastRatio(foreground: string, background: string): number {
  const left = relativeLuminance(foreground);
  const right = relativeLuminance(background);
  const lighter = Math.max(left, right);
  const darker = Math.min(left, right);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Lesbare Textfarbe auf `background`. Die bevorzugte Farbe bleibt, solange der Kontrast reicht. */
export function readableTextColor(background: string, preferred = '#ffffff'): string {
  if (contrastRatio(preferred, background) >= 4.5) return preferred;
  const best = ['#ffffff', '#1c1915'].reduce((left, right) =>
    contrastRatio(left, background) >= contrastRatio(right, background) ? left : right,
  );
  if (contrastRatio(best, background) >= 4.5) return best;
  return contrastRatio('#ffffff', background) >= contrastRatio('#000000', background)
    ? '#ffffff'
    : '#000000';
}

function relativeLuminance(hex: string): number {
  const value = hex.replace('#', '');
  const channels = [0, 2, 4].map((offset) => {
    const channel = Number.parseInt(value.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (channels[0] ?? 0) + 0.7152 * (channels[1] ?? 0) + 0.0722 * (channels[2] ?? 0);
}

export type AppIconKind = 'svg' | 'png' | 'jpeg' | 'webp';

/** Seitenname und Logo, ohne Sitzung lesbar. */
export interface PublicBranding {
  appTitle: string;
  logoPresent: boolean;
  logoVersion: string | null;
  practiceName: string;
  practiceStreet: string;
  practicePostalCode: string;
  practiceCity: string;
  practiceEmail: string;
  practicePhone: string;
  colors: BrandingColors;
}

export interface AppIconInfo {
  present: boolean;
  version: string | null;
  kind: AppIconKind | null;
}

export interface BrandingSettings {
  appTitle: string;
  logoPresent: boolean;
  logoVersion: string | null;
  iconPresent: boolean;
  iconVersion: string | null;
  iconKind: AppIconKind | null;
  iconFromLogo: boolean;
  colors: BrandingColors;
}

export interface BrandingTitleWrite {
  appTitle: string;
}

export interface BrandingColorsWrite {
  colors: BrandingColors;
}
