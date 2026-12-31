import type { NextFunction, Request, Response } from 'express';

/**
 * CSP für die gebaute Oberfläche: eigene Skripte und Worker, Blob- und Data-Bilder,
 * PDF-Vorschau per iframe derselben Herkunft oder Blob, Inline-Stile der Oberfläche.
 * wasm-unsafe-eval erlaubt die PDF-Worker von pdfjs-dist, ohne eval für Skripte.
 * HSTS setzt der Reverse Proxy, nicht die Anwendung.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' blob:",
  "worker-src 'self' blob:",
  "frame-src 'self' blob:",
  "manifest-src 'self'",
].join('; ');

export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'SAMEORIGIN',
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
} as const;

export function securityHeaders(_request: Request, response: Response, next: NextFunction): void {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    response.setHeader(name, value);
  }
  next();
}
