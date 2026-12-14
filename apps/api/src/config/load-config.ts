import { readFileSync } from 'node:fs';
import {
  DEFAULT_SESSION_TTL_MINUTES,
  MAX_SESSION_TTL_MINUTES,
  MIN_SESSION_TTL_MINUTES,
  type AppConfig,
  type AuthConfig,
  type DatabaseConfig,
  type PathsConfig,
  type SecretsConfig,
} from '@onex/shared';
import { load } from 'js-yaml';
import { ensureConfigFile } from './ensure-config';

export function loadConfig(): AppConfig {
  const path = ensureConfigFile();
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'unbekannter Fehler';
    throw new Error(`Konfiguration konnte nicht gelesen werden (${path}): ${detail}`);
  }

  const config = parseConfigYaml(raw, path);
  process.env.TZ = config.app.timezone;
  return config;
}

export function sessionSecretIsPlaceholder(secret: string): boolean {
  return secret.includes('CHANGE_ME');
}

export function parseConfigYaml(raw: string, origin: string): AppConfig {
  let parsed: unknown;
  try {
    parsed = load(raw);
  } catch {
    throw new Error(`Konfiguration ist kein gültiges YAML: ${origin}`);
  }

  const root = asRecord(parsed, origin);
  return {
    app: parseApp(root.app),
    database: parseDatabase(root.database, 'database'),
    secrets: parseSecrets(root.secrets),
    auth: parseAuth(root.auth),
    paths: parsePaths(root.paths),
  };
}

const DEFAULT_PATHS: PathsConfig = {
  invoices: '/invoices',
  documents: '/documents',
  data: '/data',
};

function parsePaths(value: unknown): PathsConfig {
  if (value === undefined || value === null) return { ...DEFAULT_PATHS };
  const record = asRecord(value, 'paths');
  return {
    invoices: parseAbsolutePath(record.invoices, 'paths.invoices', DEFAULT_PATHS.invoices),
    documents: parseAbsolutePath(record.documents, 'paths.documents', DEFAULT_PATHS.documents),
    data: parseAbsolutePath(record.data, 'paths.data', DEFAULT_PATHS.data),
  };
}

function parseAbsolutePath(value: unknown, path: string, fallback: string): string {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !value.startsWith('/') || value.split('/').includes('..')) {
    throw new Error(`Konfiguration unvollständig: ${path}`);
  }
  const trimmed = value.replace(/\/+$/, '');
  if (!/^\/[A-Za-z0-9._/-]*$/.test(trimmed) || trimmed.length === 0) {
    throw new Error(`Konfiguration unvollständig: ${path}`);
  }
  return trimmed;
}

function parseApp(value: unknown): AppConfig['app'] {
  const record = asRecord(value, 'app');
  return {
    port: requirePort(record.port, 'app.port'),
    timezone: requireTimeZone(record.timezone),
    publicUrl: parsePublicUrl(record.publicUrl),
  };
}

/** Öffentliche Adresse ohne Pfad, Benutzer oder Query. */
function parsePublicUrl(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') {
    throw new Error('Konfiguration unvollständig: app.publicUrl');
  }
  const trimmed = value.trim().replace(/\/+$/, '');
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error('Konfiguration unvollständig: app.publicUrl');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Konfiguration unvollständig: app.publicUrl');
  }
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.pathname !== '/' && url.pathname !== '')
  ) {
    throw new Error('Konfiguration unvollständig: app.publicUrl');
  }
  return `${url.protocol}//${url.host}`;
}

function parseDatabase(value: unknown, path: string): DatabaseConfig {
  const record = asRecord(value, path);
  return {
    host: requireString(record.host, `${path}.host`),
    port: requirePort(record.port, `${path}.port`),
    user: requireString(record.user, `${path}.user`),
    password: requirePassword(record.password, `${path}.password`),
    database: requireString(record.database, `${path}.database`),
  };
}

function parseSecrets(value: unknown): SecretsConfig {
  const record = asRecord(value, 'secrets');
  const encryptionKey = requireString(record.encryptionKey, 'secrets.encryptionKey');
  if (encryptionKey.length < 16) {
    throw new Error('Konfiguration unvollständig: secrets.encryptionKey');
  }
  return { encryptionKey };
}

function parseAuth(value: unknown): AuthConfig {
  const record = asRecord(value, 'auth');
  const sessionSecret = requireString(record.sessionSecret, 'auth.sessionSecret');
  if (sessionSecret.length < 16) {
    throw new Error('Konfiguration unvollständig: auth.sessionSecret');
  }
  return {
    sessionSecret,
    cookieSecure: requireBoolean(record.cookieSecure, 'auth.cookieSecure'),
    sessionTtlMinutes: parseSessionTtl(record.sessionTtlMinutes),
  };
}

function parseSessionTtl(value: unknown): number {
  if (value === undefined || value === null) return DEFAULT_SESSION_TTL_MINUTES;
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < MIN_SESSION_TTL_MINUTES ||
    value > MAX_SESSION_TTL_MINUTES
  ) {
    throw new Error('Konfiguration unvollständig: auth.sessionTtlMinutes');
  }
  return value;
}

function asRecord(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`Konfiguration unvollständig: ${path} muss ein Objekt sein.`);
  }
  return value as Record<string, unknown>;
}

function requirePassword(value: unknown, path: string): string {
  if (typeof value !== 'string') {
    throw new Error(`Konfiguration unvollständig: ${path}`);
  }
  return value;
}

function requireString(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Konfiguration unvollständig: ${path}`);
  }
  return value;
}

function requirePort(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error(`Konfiguration unvollständig: ${path}`);
  }
  return value;
}

function requireBoolean(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') {
    throw new Error(`Konfiguration unvollständig: ${path}`);
  }
  return value;
}

function requireTimeZone(value: unknown): string {
  const zone = requireString(value, 'app.timezone');
  try {
    Intl.DateTimeFormat('de-DE', { timeZone: zone });
  } catch {
    throw new Error(`Konfiguration ungültig: app.timezone '${zone}' ist keine Zeitzone.`);
  }
  return zone;
}
