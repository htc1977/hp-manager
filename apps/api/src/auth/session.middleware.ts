import type { AppConfig } from '@hp/shared';
import type { CookieOptions, Request, RequestHandler, Response } from 'express';
import session from 'express-session';

export const SESSION_COOKIE = 'hp.sid';
export const PORTAL_SESSION_COOKIE = 'hp.portal.sid';

export function sessionMaxAgeMs(minutes: number): number {
  return minutes * 60 * 1000;
}

export function sessionCookieOptions(config: AppConfig): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.auth.cookieSecure,
    maxAge: sessionMaxAgeMs(config.auth.sessionTtlMinutes),
    path: '/api',
  };
}

declare module 'express-session' {
  interface SessionData {
    user?: import('@hp/shared').AuthUser;
    portal?: import('@hp/shared').PortalPrincipal;
    pendingStaffOtp?: import('./staff-otp').PendingStaffOtp;
    pendingStaffOtpManage?: import('./staff-otp').PendingStaffOtp;
  }
}

export type SessionUserPatch = {
  displayName?: string;
  role?: string;
};

/** Beendet oder aktualisiert Sitzungen. Der Store setzt die Funktionen beim Start. */
export const sessionControl: {
  endUserSessions(userId: number, exceptSessionId?: string): void;
  updateUser(userId: number, patch: SessionUserPatch): void;
} = {
  endUserSessions() {},
  updateUser() {},
};

export function createSessionMiddleware(config: AppConfig): RequestHandler {
  const staffStore = new ProcessSessionStore();
  const portalStore = new ProcessSessionStore();
  sessionControl.endUserSessions = (userId, exceptSessionId) =>
    staffStore.endUserSessions(userId, exceptSessionId);
  sessionControl.updateUser = (userId, patch) => staffStore.updateUser(userId, patch);
  const staff = session({
    name: SESSION_COOKIE,
    secret: config.auth.sessionSecret,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    store: staffStore,
    cookie: sessionCookieOptions(config),
  });
  const portal = session({
    name: PORTAL_SESSION_COOKIE,
    secret: config.auth.sessionSecret,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    store: portalStore,
    cookie: sessionCookieOptions(config),
  });
  return (request, response, next) => {
    if (isPortalApi(request)) {
      portal(request, response, next);
      return;
    }
    staff(request, response, next);
  };
}

export function isPortalApi(request: Pick<Request, 'path' | 'url'>): boolean {
  const path = request.path || request.url.split('?')[0] || '';
  return path === '/api/portal' || path.startsWith('/api/portal/');
}

/**
 * Eine Sitzung je Prozess. Ein Neustart beendet alle Anmeldungen.
 * Eigene Klasse, damit express-session in Produktion nicht vor dem MemoryStore warnt.
 */
class ProcessSessionStore extends session.Store {
  private readonly sessions = new Map<string, session.SessionData>();

  constructor() {
    super();
  }

  get(sid: string, callback: (err: unknown, session?: session.SessionData | null) => void): void {
    callback(null, this.sessions.get(sid) ?? null);
  }

  set(sid: string, sess: session.SessionData, callback?: (err?: unknown) => void): void {
    this.sessions.set(sid, sess);
    callback?.();
  }

  destroy(sid: string, callback?: (err?: unknown) => void): void {
    this.sessions.delete(sid);
    callback?.();
  }

  touch(sid: string, sess: session.SessionData, callback?: () => void): void {
    this.sessions.set(sid, sess);
    callback?.();
  }

  endUserSessions(userId: number, exceptSessionId?: string): void {
    for (const [sid, data] of this.sessions) {
      if (sid === exceptSessionId) continue;
      if (data.user?.id === userId) this.sessions.delete(sid);
    }
  }

  updateUser(userId: number, patch: SessionUserPatch): void {
    for (const data of this.sessions.values()) {
      if (data.user?.id !== userId) continue;
      if (patch.displayName !== undefined) data.user.displayName = patch.displayName;
      if (patch.role !== undefined) data.user.role = patch.role;
    }
  }
}

export function clearSessionCookie(
  response: Response,
  secure: boolean,
  name: string = SESSION_COOKIE,
): void {
  response.clearCookie(name, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/api',
  });
}
