import { DEFAULT_BRANDING_COLORS, isHexColor, type BrandingColors } from '@hp/shared';

export const BRANDING_CACHE_KEY = 'hp.branding-colors';

type CacheStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** Zuletzt geladene Farben. Unbekannte oder ungültige Werte fallen auf den Standard zurück. */
export function readCachedColors(storage: () => CacheStorage): BrandingColors | null {
  try {
    const raw = storage().getItem(BRANDING_CACHE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const stored = parsed as Record<string, unknown>;
    const colors: BrandingColors = { ...DEFAULT_BRANDING_COLORS };
    for (const key of Object.keys(colors) as (keyof BrandingColors)[]) {
      const value = stored[key];
      if (typeof value === 'string' && isHexColor(value)) colors[key] = value.trim();
    }
    return colors;
  } catch {
    return null;
  }
}

export function writeCachedColors(storage: () => CacheStorage, colors: BrandingColors): void {
  try {
    storage().setItem(BRANDING_CACHE_KEY, JSON.stringify(colors));
  } catch {
    // Ohne Speicher gelten bis zur Antwort die Standardfarben.
  }
}
