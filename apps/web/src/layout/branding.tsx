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
  root.style.setProperty('--color-muted', mixHex(colors.ink, colors.paper, 0.72));
}

function mixHex(foreground: string, background: string, amount: number): string {
  const left = hexChannels(foreground);
  const right = hexChannels(background);
  return `#${left
    .map((channel, index) =>
      Math.round(channel * amount + (right[index] ?? 0) * (1 - amount))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

function hexChannels(hex: string): number[] {
  const value = hex.replace('#', '');
  return [0, 2, 4].map((offset) => Number.parseInt(value.slice(offset, offset + 2), 16));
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
  const [brand, setBrand] = useState(EMPTY_BRAND);

  const refresh = useCallback(() => {
    api<PublicBranding>('/api/branding')
      .then((row) => {
        const colors = row.colors ?? { ...DEFAULT_BRANDING_COLORS };
        setBrand({
          appTitle: row.appTitle || DEFAULT_APP_TITLE,
          logoPresent: row.logoPresent,
          logoVersion: row.logoVersion,
          practiceName: row.practiceName ?? '',
          practiceStreet: row.practiceStreet ?? '',
          practicePostalCode: row.practicePostalCode ?? '',
          practiceCity: row.practiceCity ?? '',
          practiceEmail: row.practiceEmail ?? '',
          practicePhone: row.practicePhone ?? '',
          colors,
        });
        applyBrandingColors(colors);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    document.title = brand.appTitle;
    return () => {
      document.title = DEFAULT_APP_TITLE;
    };
  }, [brand.appTitle]);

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
