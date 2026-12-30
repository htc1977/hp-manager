import { createContext, useContext, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';

/** Ursprung, den Links innerhalb eines Bereichs an die Zielseite weitergeben. */
export type NavOrigin =
  | { kind: 'patient'; patientId: number; tab: string }
  | { kind: 'list'; path: string; label: string };

const OriginContext = createContext<NavOrigin | null>(null);

export function OriginProvider({
  origin,
  children,
}: {
  origin: NavOrigin | null;
  children: ReactNode;
}) {
  return <OriginContext.Provider value={origin}>{children}</OriginContext.Provider>;
}

/** Zustand für die Navigation, der den Ursprung mitführt. */
export function originState(
  origin: NavOrigin | null,
  extra?: Record<string, unknown>,
): Record<string, unknown> | undefined {
  if (!origin) return extra;
  return { ...extra, origin };
}

export function readOrigin(state: unknown): NavOrigin | null {
  if (!state || typeof state !== 'object') return null;
  const origin = (state as { origin?: Partial<Record<string, unknown>> }).origin;
  if (!origin || typeof origin !== 'object') return null;
  if (
    origin.kind === 'patient' &&
    typeof origin.patientId === 'number' &&
    typeof origin.tab === 'string'
  ) {
    return { kind: 'patient', patientId: origin.patientId, tab: origin.tab };
  }
  if (
    origin.kind === 'list' &&
    typeof origin.path === 'string' &&
    origin.path.startsWith('/') &&
    !origin.path.startsWith('//') &&
    typeof origin.label === 'string'
  ) {
    return { kind: 'list', path: origin.path, label: origin.label };
  }
  return null;
}

export function useOriginState(): Record<string, unknown> | undefined {
  return originState(useContext(OriginContext));
}

/** Link, der den Ursprung des umgebenden Bereichs mitgibt. */
export function OriginLink(props: LinkProps) {
  const state = useOriginState();
  return <Link state={state} {...props} />;
}
