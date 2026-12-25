export const APP_TITLE_MAX = 80;
export const LOGO_BYTE_LIMIT = 1024 * 1024;
export const ICON_BYTE_LIMIT = 1024 * 1024;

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
}

export interface BrandingTitleWrite {
  appTitle: string;
}
