const ORIGIN = 'http://intern.invalid';

/** Seiten außerhalb der Mitarbeiterverwaltung sind kein Rücksprungziel. */
const EXCLUDED = [
  '/login',
  '/passwort-vergessen',
  '/passwort-zuruecksetzen',
  '/portal',
  '/rechnung',
  '/api',
];

function isExcluded(pathname: string): boolean {
  const lower = pathname.toLowerCase();
  return EXCLUDED.some((prefix) => lower === prefix || lower.startsWith(`${prefix}/`));
}

function hasUnsafeCharacter(value: string): boolean {
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (char === '\\' || code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/** Liefert einen internen Pfad der Mitarbeiterverwaltung oder `null`. */
export function safeReturnPath(value: string | null | undefined): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return null;
  if (hasUnsafeCharacter(value)) return null;
  let url: URL;
  let decoded: string;
  try {
    url = new URL(value, ORIGIN);
    decoded = decodeURIComponent(url.pathname);
  } catch {
    return null;
  }
  // `/..//example.org` wird beim Auflösen zu `//example.org`.
  if (url.origin !== ORIGIN || url.pathname.startsWith('//')) return null;
  if (decoded.startsWith('//') || hasUnsafeCharacter(decoded)) return null;
  if (isExcluded(decoded)) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Adresse der Anmeldeseite, die nach der Anmeldung zur bisherigen Seite zurückführt. */
export function loginPath(location: { pathname: string; search: string; hash: string }): string {
  const next = safeReturnPath(`${location.pathname}${location.search}${location.hash}`);
  if (!next || next === '/') return '/login';
  return `/login?next=${encodeURIComponent(next)}`;
}
