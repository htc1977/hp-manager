import { Injectable } from '@nestjs/common';

export const STAFF_LOGIN_ATTEMPTS = 5;
export const STAFF_IP_ATTEMPTS = 20;
export const STAFF_LOGIN_LOCK_MS = 15 * 60 * 1000;
export const STAFF_LOGIN_LOCKED =
  'Zu viele Fehlversuche. Bitte versuchen Sie es in 15 Minuten erneut.';

export const PORTAL_CODE_COOLDOWN_MS = 60_000;
export const PORTAL_CODE_WINDOW_MS = 15 * 60 * 1000;
export const PORTAL_CODE_REQUESTS = 5;
export const PORTAL_LOGIN_WINDOW_ATTEMPTS = 5;

export const PORTAL_CODE_COOLDOWN =
  'Bitte warten Sie eine Minute, bevor Sie einen neuen Code anfordern.';
export const PORTAL_CODE_LIMIT =
  'Zu viele Codes wurden angefordert. Bitte versuchen Sie es später erneut.';
export const PORTAL_LOGIN_LOCKED = 'Zu viele Fehlversuche. Bitte versuchen Sie es später erneut.';

type FailureBucket = {
  failures: number;
  lockedUntil: number;
};

type RequestBucket = {
  lastAt: number;
  count: number;
  windowStart: number;
};

/**
 * Zähler für einen einzelnen Container. Ein Neustart setzt den Speicher zurück.
 * Portal-Sperren über Codes liegen zusätzlich in der Datenbank.
 */
@Injectable()
export class LoginThrottle {
  private readonly staffUsers = new Map<string, FailureBucket>();
  private readonly staffIps = new Map<string, FailureBucket>();
  private readonly portalRequests = new Map<string, RequestBucket>();

  staffBlocked(username: string, ip: string, now = Date.now()): boolean {
    return (
      this.locked(this.staffUsers, userKey(username), now) ||
      this.locked(this.staffIps, ipKey(ip), now)
    );
  }

  staffFailed(username: string, ip: string, now = Date.now()): void {
    this.fail(this.staffUsers, userKey(username), STAFF_LOGIN_ATTEMPTS, now);
    this.fail(this.staffIps, ipKey(ip), STAFF_IP_ATTEMPTS, now);
  }

  staffSucceeded(username: string): void {
    this.staffUsers.delete(userKey(username));
  }

  portalUnknownBlocked(emailKey: string, now = Date.now()): 'cooldown' | 'limit' | null {
    const bucket = this.portalRequests.get(emailKey);
    if (!bucket) return null;
    if (now - bucket.windowStart >= PORTAL_CODE_WINDOW_MS) {
      this.portalRequests.delete(emailKey);
      return null;
    }
    if (bucket.count >= PORTAL_CODE_REQUESTS) return 'limit';
    if (now - bucket.lastAt < PORTAL_CODE_COOLDOWN_MS) return 'cooldown';
    return null;
  }

  portalUnknownRecord(emailKey: string, now = Date.now()): void {
    const bucket = this.portalRequests.get(emailKey);
    if (!bucket || now - bucket.windowStart >= PORTAL_CODE_WINDOW_MS) {
      this.portalRequests.set(emailKey, { lastAt: now, count: 1, windowStart: now });
      return;
    }
    bucket.lastAt = now;
    bucket.count += 1;
  }

  private locked(store: Map<string, FailureBucket>, key: string, now: number): boolean {
    const bucket = store.get(key);
    if (!bucket) return false;
    if (bucket.lockedUntil > now) return true;
    if (bucket.lockedUntil > 0 && bucket.lockedUntil <= now) {
      store.delete(key);
    }
    return false;
  }

  private fail(store: Map<string, FailureBucket>, key: string, limit: number, now: number): void {
    const current = store.get(key);
    if (current && current.lockedUntil > now) return;
    const failures = (current && current.lockedUntil === 0 ? current.failures : 0) + 1;
    store.set(key, {
      failures,
      lockedUntil: failures >= limit ? now + STAFF_LOGIN_LOCK_MS : 0,
    });
  }
}

export function portalCodeOnCooldown(createdAt: Date | null, now: Date): boolean {
  if (!createdAt) return false;
  return now.getTime() - createdAt.getTime() < PORTAL_CODE_COOLDOWN_MS;
}

export function portalWindowStart(now: Date): Date {
  return new Date(now.getTime() - PORTAL_CODE_WINDOW_MS);
}

function userKey(username: string): string {
  return username.trim().toLowerCase();
}

function ipKey(ip: string): string {
  return ip.trim() || 'unknown';
}
