import express from 'express';
import type { Express, NextFunction, Request, Response } from 'express';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

export function resolveWebRoot(): string | undefined {
  const candidates = [
    process.env.ONEX_WEB_ROOT,
    resolve(__dirname, '../../../web/dist'),
    resolve(process.cwd(), 'apps/web/dist'),
    '/opt/onex/web',
  ].filter((value): value is string => Boolean(value));

  return candidates.find((candidate) => existsSync(resolve(candidate, 'index.html')));
}

export function mountWeb(server: Express, webRoot: string): void {
  server.use(express.static(webRoot, { index: false }));
  server.use((req: Request, res: Response, next: NextFunction) => {
    if (!isSpaPath(req.method, req.originalUrl || req.url)) {
      next();
      return;
    }
    res.sendFile(resolve(webRoot, 'index.html'), (error) => {
      if (error) {
        next(error);
      }
    });
  });
}

function isSpaPath(method: string, originalUrl: string): boolean {
  if (method !== 'GET' && method !== 'HEAD') {
    return false;
  }
  const path = originalUrl.split('?')[0] ?? '/';
  return !path.startsWith('/api') && !path.includes('.');
}
