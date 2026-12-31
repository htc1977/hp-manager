import { NestFactory } from '@nestjs/core';
import { ValidationPipe, type INestApplication, type LogLevel } from '@nestjs/common';
import { ExpressAdapter } from '@nestjs/platform-express';
import type { AppConfig } from '@hp/shared';
import express from 'express';
import type { Express } from 'express';
import { createSessionMiddleware } from './auth/session.middleware';
import { ensureConfigFile } from './config/ensure-config';
import { loadConfig } from './config/load-config';
import { brandingDir } from './admin/branding-logo';
import { mountAppIcons } from './http/icon-middleware';
import { securityHeaders } from './http/security-headers';
import { mountWeb, resolveWebRoot } from './http/spa.middleware';
import { validationException } from './http/validation-errors';
import { AppModule } from './app.module';

export type RunningApp = {
  app: INestApplication;
  config: AppConfig;
  configPath: string;
};

/**
 * Session und die Oberfläche hängen vor den Nest-Routen.
 * Nur so erreichen Dateien und Client-Routen den Prozess, die kein Controller ist.
 */
export async function createApplication(logger?: LogLevel[] | false): Promise<RunningApp> {
  const configPath = ensureConfigFile();
  const config = loadConfig();
  const server = express();
  server.use(securityHeaders);
  server.use(createSessionMiddleware(config));
  mountAppIcons(server, brandingDir(config.paths.data));
  const webRoot = resolveWebRoot();
  if (webRoot) {
    mountWeb(server, webRoot);
  }
  if (config.auth.cookieSecure) {
    server.set('trust proxy', 1);
  }
  // 40 Positionen mit je 30 000 Zeichen, auch mit Mehrbyte-Zeichen und JSON-Maskierung.
  const invoiceJson = express.json({ limit: '12mb' });
  server.post(['/api/invoices', '/api/invoices/preview'], (request, response, next) => {
    if (request.session?.user) invoiceJson(request, response, next);
    else next();
  });
  server.use(express.json({ limit: '1mb' }));
  server.use(express.urlencoded({ extended: true, limit: '1mb' }));

  const app = await NestFactory.create(AppModule, new ExpressAdapter(server as Express), {
    logger: logger ?? ['log', 'error', 'warn'],
    bodyParser: false,
  });
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: validationException,
    }),
  );
  app.enableShutdownHooks();
  return { app, config, configPath };
}
