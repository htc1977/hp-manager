import type { Express, NextFunction, Request, Response } from 'express';
import { PUBLIC_ICON_FILES, readPublicIcon } from '../admin/app-icon';

const PATHS = new Set(Object.keys(PUBLIC_ICON_FILES).map((name) => `/${name}`));

/**
 * Liegt ein eigenes Icon, ersetzt es die mitgelieferten Dateien unter denselben Pfaden.
 * Ohne Upload bleibt die Datei aus dem Web-Build.
 */
export function mountAppIcons(server: Express, dir: string): void {
  server.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    const path = (req.path || '/').split('?')[0] ?? '/';
    if (!PATHS.has(path)) {
      next();
      return;
    }
    const name = path.slice(1);
    void readPublicIcon(dir, name)
      .then((result) => {
        if (result.status === 'absent' || result.status === 'unknown') {
          next();
          return;
        }
        if (result.status === 'suppress') {
          res.status(404).end();
          return;
        }
        res.setHeader('Cache-Control', 'no-cache');
        res.type(result.type);
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        res.send(result.bytes);
      })
      .catch(next);
  });
}
