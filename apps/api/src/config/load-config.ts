import { readFileSync } from 'node:fs';
import { load } from 'js-yaml';
import {
  defaultEditorFormats,
  DEFAULT_SESSION_TTL_MINUTES,
  EDITOR_AREAS,
  EDITOR_FORMATS,
  MAX_SESSION_TTL_MINUTES,
  MIN_SESSION_TTL_MINUTES,
  type AppConfig,
  type AuthConfig,
  type AuthUserConfig,
  type DatabaseConfig,
  type EditorArea,
  type EditorConfig,
  type EditorFormat,
  type PathsConfig,
  type SecretsConfig,
} from '@hp/shared';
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
    editor: parseEditor(root.editor),
  };
}

function parseEditor(value: unknown): EditorConfig {
  const record = value === undefined || value === null ? {} : asRecord(value, 'editor');
  for (const key of Object.keys(record)) {
    if (!(EDITOR_AREAS as readonly string[]).includes(key)) {
      throw new Error(`Konfiguration ungültig: editor.${key} ist kein bekannter Bereich.`);
    }
  }
  return {
    sitzungen: parseEditorFormats(record.sitzungen, 'sitzungen'),
    therapieplaene: parseEditorFormats(record.therapieplaene, 'therapieplaene'),
    rechnungen: parseEditorFormats(record.rechnungen, 'rechnungen'),
    vorlagen: parseEditorFormats(record.vorlagen, 'vorlagen'),
  };
}

function parseEditorFormats(value: unknown, area: EditorArea): EditorFormat[] {
  const path = `editor.${area}`;
  if (value === undefined || value === null) return [...defaultEditorFormats(area)];
  if (!Array.isArray(value)) {
    throw new Error(`Konfiguration ungültig: ${path} muss eine Liste sein.`);
  }
  for (const entry of value) {
    if (!(EDITOR_FORMATS as readonly unknown[]).includes(entry)) {
      throw new Error(
        `Konfiguration ungültig: ${path} '${String(entry)}' ist kein Format. Erlaubt: ${EDITOR_FORMATS.join(', ')}.`,
      );
    }
  }
  return EDITOR_FORMATS.filter((format) => value.includes(format));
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
    users: parseUsers(record.users),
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

function parseUsers(value: unknown): AuthUserConfig[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw new Error('Konfiguration unvollständig: auth.users');
  }

  const seen = new Set<string>();
  return value.map((entry, index) => {
    const path = `auth.users[${index}]`;
    const record = asRecord(entry, path);
    const username = requireUsername(record.username, `${path}.username`);
    if (seen.has(username)) {
      throw new Error(`Konfiguration unvollständig: ${path}.username ist mehrfach vergeben.`);
    }
    seen.add(username);
    const password = requireSecret(record.password, `${path}.password`);
    const email = parseOptionalEmail(record.email, `${path}.email`);
    return {
      username,
      displayName: requireDisplayName(record.displayName, `${path}.displayName`),
      password,
      ...(email ? { email } : {}),
    };
  });
}

function parseOptionalEmail(value: unknown, path: string): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
    throw new Error(`Konfiguration unvollständig: ${path}`);
  }
  return value.trim();
}

function requireUsername(value: unknown, path: string): string {
  const username = requireString(value, path).trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(username)) {
    throw new Error(`Konfiguration unvollständig: ${path}`);
  }
  return username;
}

function requireDisplayName(value: unknown, path: string): string {
  const name = requireString(value, path).trim();
  if (name.length > 120 || hasControlChar(name)) {
    throw new Error(`Konfiguration unvollständig: ${path}`);
  }
  return name;
}

function hasControlChar(value: string): boolean {
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code <= 31 || code === 127) {
      return true;
    }
  }
  return false;
}

function requireSecret(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Konfiguration unvollständig: ${path}`);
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
