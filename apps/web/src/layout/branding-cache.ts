import {
  DEFAULT_APP_TITLE,
  DEFAULT_BRANDING_COLORS,
  isHexColor,
  type BrandingColors,
} from '@hp/shared';

export const BRANDING_CACHE_KEY = 'hp.branding-colors';
export const BRANDING_PUBLIC_CACHE_KEY = 'hp.branding-public';

type CacheStorage = Pick<Storage, 'getItem' | 'setItem'>;

export type CachedPublicBranding = {
  appTitle: string;
  logoPresent: boolean;
  logoVersion: string | null;
  practiceName: string;
  practiceStreet: string;
  practicePostalCode: string;
  practiceCity: string;
  practiceEmail: string;
  practicePhone: string;
};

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

export function readCachedPublicBranding(storage: () => CacheStorage): CachedPublicBranding | null {
  try {
    const raw = storage().getItem(BRANDING_PUBLIC_CACHE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const stored = parsed as Record<string, unknown>;
    return {
      appTitle: textOf(stored.appTitle) || DEFAULT_APP_TITLE,
      logoPresent: stored.logoPresent === true,
      logoVersion: textOf(stored.logoVersion) || null,
      practiceName: textOf(stored.practiceName),
      practiceStreet: textOf(stored.practiceStreet),
      practicePostalCode: textOf(stored.practicePostalCode),
      practiceCity: textOf(stored.practiceCity),
      practiceEmail: textOf(stored.practiceEmail),
      practicePhone: textOf(stored.practicePhone),
    };
  } catch {
    return null;
  }
}

export function writeCachedPublicBranding(
  storage: () => CacheStorage,
  branding: CachedPublicBranding,
): void {
  try {
    storage().setItem(BRANDING_PUBLIC_CACHE_KEY, JSON.stringify(branding));
  } catch {
    // Ohne Speicher erscheint der Praxisname erst nach der Antwort.
  }
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
