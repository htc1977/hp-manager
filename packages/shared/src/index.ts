export const SERVICE_NAME = 'onex';

export const DEFAULT_SESSION_TTL_MINUTES = 480;
export const MIN_SESSION_TTL_MINUTES = 15;
export const MAX_SESSION_TTL_MINUTES = 43_200;

export type HealthResponse = {
  status: 'ok';
  service: typeof SERVICE_NAME;
  timezone: string;
};

export type DatabaseConfig = {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
};

export type PathsConfig = {
  invoices: string;
  documents: string;
  data: string;
};

export type SecretsConfig = {
  encryptionKey: string;
};

export type AuthConfig = {
  sessionSecret: string;
  cookieSecure: boolean;
  sessionTtlMinutes: number;
};

export type AppConfig = {
  app: {
    port: number;
    timezone: string;
    publicUrl: string | null;
  };
  database: DatabaseConfig;
  paths: PathsConfig;
  secrets: SecretsConfig;
  auth: AuthConfig;
};
