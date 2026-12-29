import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const webRoot = path.dirname(fileURLToPath(import.meta.url));
const version = JSON.parse(readFileSync(path.resolve(webRoot, '../../package.json'), 'utf8'))
  .version as string;
writeFileSync(
  path.resolve(webRoot, '../../packages/shared/src/app-version.ts'),
  `/** Aus der Root-package.json erzeugt. Nicht von Hand ändern. */\nexport const APP_VERSION = '${version}';\n`,
);

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@hp/shared': path.resolve(webRoot, '../../packages/shared/src/index.ts'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:3000',
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
