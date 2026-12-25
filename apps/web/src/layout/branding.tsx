import { DEFAULT_APP_TITLE, type PublicBranding } from '@hp/shared';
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
  refresh: () => void;
};

const BrandingContext = createContext<Branding | null>(null);

export function logoSrc(branding: Pick<Branding, 'logoPresent' | 'logoVersion'>): string | null {
  if (!branding.logoPresent || !branding.logoVersion) return null;
  return `/api/branding/logo?v=${encodeURIComponent(branding.logoVersion)}`;
}

export function BrandingProvider({ children }: { children: ReactNode }) {
  const [brand, setBrand] = useState({
    appTitle: DEFAULT_APP_TITLE,
    logoPresent: false,
    logoVersion: null as string | null,
    practiceName: '',
    practiceStreet: '',
    practicePostalCode: '',
    practiceCity: '',
    practiceEmail: '',
    practicePhone: '',
  });

  const refresh = useCallback(() => {
    api<PublicBranding>('/api/branding')
      .then((row) => {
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
        });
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
      appTitle: DEFAULT_APP_TITLE,
      logoPresent: false,
      logoVersion: null,
      practiceName: '',
      practiceStreet: '',
      practicePostalCode: '',
      practiceCity: '',
      practiceEmail: '',
      practicePhone: '',
      refresh: () => undefined,
    };
  }
  return value;
}
