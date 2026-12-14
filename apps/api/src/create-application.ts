import { ValidationPipe, type INestApplication, type LogLevel } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import type { AppConfig } from '@onex/shared';
import express from 'express';
import type { Express } from 'express';
import { AppModule } from './app.module';
import { ensureConfigFile } from './config/ensure-config';
import { loadConfig } from './config/load-config';
import { mountWeb, resolveWebRoot } from './http/spa.middleware';
import { validationException } from './http/validation-errors';

export type RunningApp = {
  app: INestApplication;
  config: AppConfig;
  configPath: string;
};

/**
 * Die gebaute Oberfläche hängt vor den Nest-Routen.
 * Dateien und Client-Routen erreichen so den Prozess, ohne ein eigener Controller zu sein.
 */
export async function createApplication(logger?: LogLevel[] | false): Promise<RunningApp> {
  const configPath = ensureConfigFile();
  const config = loadConfig();
  const server = express();
  const webRoot = resolveWebRoot();
  if (webRoot) {
    mountWeb(server, webRoot);
  }
  if (config.auth.cookieSecure) {
    server.set('trust proxy', 1);
  }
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
