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
  });

  const refresh = useCallback(() => {
    api<PublicBranding>('/api/branding')
      .then((row) => {
        setBrand({
          appTitle: row.appTitle || DEFAULT_APP_TITLE,
          logoPresent: row.logoPresent,
          logoVersion: row.logoVersion,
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
      refresh: () => undefined,
    };
  }
  return value;
}
