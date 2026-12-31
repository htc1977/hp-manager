import {
  DEFAULT_APP_TITLE,
  DEFAULT_BRANDING_COLORS,
  readableTextColor,
  type BrandingColors,
  type PublicBranding,
} from '@hp/shared';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api } from '../api';
import {
  readCachedColors,
  readCachedPublicBranding,
  writeCachedColors,
  writeCachedPublicBranding,
} from './branding-cache';
import { deriveContrastColors } from './contrast';

export type Branding = {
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
  refresh: () => void;
};

const BrandingContext = createContext<Branding | null>(null);

export function logoSrc(branding: Pick<Branding, 'logoPresent' | 'logoVersion'>): string | null {
  if (!branding.logoPresent || !branding.logoVersion) return null;
  return `/api/branding/logo?v=${encodeURIComponent(branding.logoVersion)}`;
}

export function applyBrandingColors(colors: BrandingColors) {
  const root = document.documentElement;
  root.style.setProperty('--color-paper', colors.paper);
  root.style.setProperty('--color-card', colors.card);
  root.style.setProperty('--color-ink', colors.ink);
  root.style.setProperty('--color-accent', colors.accent);
  root.style.setProperty('--color-line', colors.line);
  root.style.setProperty('--color-chart-revenue', colors.chartRevenue);
  root.style.setProperty('--color-chart-util', colors.chartUtil);
  root.style.setProperty('--color-chart-treatment', colors.chartTreatment);
  root.style.setProperty('--color-week-event', colors.weekEvent);
  root.style.setProperty('--color-week-external', colors.weekExternal);
  root.style.setProperty('--color-danger', colors.danger);
  root.style.setProperty('--color-on-danger', readableTextColor(colors.danger));
  root.style.setProperty('--color-input', colors.input);
  root.style.setProperty('--color-on-input', readableTextColor(colors.input, colors.ink));
  root.style.setProperty('--color-secondary', colors.secondary);
  root.style.setProperty('--color-on-secondary', readableTextColor(colors.secondary, colors.ink));
  const derived = deriveContrastColors(colors);
  root.style.setProperty('--color-text', derived.text);
  root.style.setProperty('--color-muted', derived.muted);
  root.style.setProperty('--color-placeholder', derived.placeholder);
  root.style.setProperty('--color-input-line', derived.inputLine);
  root.style.setProperty('--color-accent-text', derived.accentText);
  root.style.setProperty('--color-danger-text', derived.dangerText);
  root.style.setProperty('--color-danger-surface', derived.dangerSurface);
  root.style.setProperty('--color-danger-surface-hover', derived.dangerSurfaceHover);
  root.style.setProperty('--color-on-danger-surface', derived.onDangerSurface);
  root.style.setProperty('--color-danger-surface-text', derived.dangerSurfaceText);
  root.style.setProperty('--color-danger-surface-line', derived.dangerSurfaceLine);
  root.style.setProperty('--color-switch-off', derived.switchOff);
  root.style.setProperty('--color-switch-off-knob', derived.switchOffKnob);
  root.style.setProperty('--color-switch-on', derived.switchOn);
  root.style.setProperty('--color-switch-on-knob', derived.switchOnKnob);
  root.style.setProperty('--color-check', derived.check);
  root.style.setProperty('--color-disabled', derived.disabled);
  root.style.setProperty('--color-on-disabled', derived.onDisabled);
  root.style.setProperty('--color-week-off', derived.weekOff);
  root.style.setProperty('--color-week-line', derived.weekLine);
  root.style.setProperty('--color-week-half-line', derived.weekHalfLine);
  root.style.setProperty('--color-cancelled-line', derived.cancelledLine);
  root.style.setProperty('--color-cancelled-text', derived.cancelledText);
}

const storage = () => window.localStorage;

/** Wendet gespeicherte Farben an und merkt sie für den nächsten Start. */
export function applySavedBrandingColors(colors: BrandingColors) {
  applyBrandingColors(colors);
  writeCachedColors(storage, colors);
}

/** Vor dem ersten Rendern aufrufen, damit keine Standardfarbe aufblitzt. */
export function applyCachedBrandingColors() {
  applyBrandingColors(readCachedColors(storage) ?? DEFAULT_BRANDING_COLORS);
}

const EMPTY_BRAND: Omit<Branding, 'refresh'> = {
  appTitle: DEFAULT_APP_TITLE,
  logoPresent: false,
  logoVersion: null,
  practiceName: '',
  practiceStreet: '',
  practicePostalCode: '',
  practiceCity: '',
  practiceEmail: '',
  practicePhone: '',
  colors: { ...DEFAULT_BRANDING_COLORS },
};

export function BrandingProvider({ children }: { children: ReactNode }) {
  const [brand, setBrand] = useState(() => {
    const cached = readCachedPublicBranding(storage);
    return {
      ...EMPTY_BRAND,
      ...cached,
      colors: readCachedColors(storage) ?? EMPTY_BRAND.colors,
    };
  });

  const refresh = useCallback(() => {
    api<PublicBranding>('/api/branding')
      .then((row) => {
        const colors = row.colors ?? { ...DEFAULT_BRANDING_COLORS };
        const next = {
          appTitle: row.appTitle || DEFAULT_APP_TITLE,
          logoPresent: row.logoPresent,
          logoVersion: row.logoVersion,
          practiceName: row.practiceName ?? '',
          practiceStreet: row.practiceStreet ?? '',
          practicePostalCode: row.practicePostalCode ?? '',
          practiceCity: row.practiceCity ?? '',
          practiceEmail: row.practiceEmail ?? '',
          practicePhone: row.practicePhone ?? '',
        };
        setBrand({ ...next, colors });
        writeCachedPublicBranding(storage, next);
        applySavedBrandingColors(colors);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const value = useMemo(() => ({ ...brand, refresh }), [brand, refresh]);
  return <BrandingContext.Provider value={value}>{children}</BrandingContext.Provider>;
}

export function useBranding(): Branding {
  const value = useContext(BrandingContext);
  if (!value) {
    return {
      ...EMPTY_BRAND,
      refresh: () => undefined,
    };
  }
  return value;
}
