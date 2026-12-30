export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const SESSION_EXPIRED_MESSAGE =
  'Ihre Sitzung ist abgelaufen. Bitte melden Sie sich erneut an.';

/** Endpunkte, deren 401 keine abgelaufene Mitarbeiter-Anmeldung bedeutet. */
const OUTSIDE_STAFF_SESSION = [
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/password-reset',
  '/api/portal',
  '/api/download',
  '/api/branding',
  '/api/health',
];

let sessionExpired: (() => void) | null = null;
let sessionGeneration = 0;

/** Meldet eine abgelaufene Mitarbeiter-Anmeldung zentral. Die Rückgabe meldet den Empfänger ab. */
export function onSessionExpired(handler: () => void): () => void {
  sessionExpired = handler;
  sessionGeneration += 1;
  return () => {
    if (sessionExpired === handler) sessionExpired = null;
  };
}

export function isStaffSessionPath(path: string): boolean {
  const pathname = path.split(/[?#]/, 1)[0] ?? '';
  if (!pathname.startsWith('/api/')) return false;
  return !OUTSIDE_STAFF_SESSION.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** Wie `fetch`, meldet aber eine abgelaufene Mitarbeiter-Anmeldung. */
export async function sessionFetch(path: string, init?: RequestInit): Promise<Response> {
  const generation = sessionGeneration;
  const response = await fetch(path, { credentials: 'include', ...init });
  // Verspätete Antworten einer früheren Anmeldung beenden keine neue.
  if (
    response.status === 401 &&
    generation === sessionGeneration &&
    isStaffSessionPath(path) &&
    sessionExpired
  ) {
    const handler = sessionExpired;
    sessionExpired = null;
    handler();
  }
  return response;
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await send(path, init);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export async function apiBlob(path: string, init?: RequestInit): Promise<Blob> {
  return (await send(path, init)).blob();
}

async function send(path: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  if (
    init?.body !== undefined &&
    !(init.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }
  const response = await sessionFetch(path, { ...init, headers });
  if (!response.ok) {
    if (response.status === 401 && isStaffSessionPath(path)) {
      throw new ApiError(401, SESSION_EXPIRED_MESSAGE);
    }
    throw new ApiError(response.status, await errorMessage(response));
  }
  return response;
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: unknown };
    if (Array.isArray(body.message)) return body.message.join(' ');
    if (typeof body.message === 'string' && body.message !== 'Unauthorized') return body.message;
  } catch {
    // Die Antwort hat keinen JSON-Körper.
  }
  if (response.status === 401) return 'Bitte melden Sie sich an.';
  return `Anfrage fehlgeschlagen (${response.status}).`;
}
