import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const sharedRoot = dirname(fileURLToPath(import.meta.url));
const version = JSON.parse(readFileSync(join(sharedRoot, '../../package.json'), 'utf8')).version;

writeFileSync(
  join(sharedRoot, 'src/app-version.ts'),
  `/** Aus der Root-package.json erzeugt. Nicht von Hand ändern. */\nexport const APP_VERSION = '${version}';\n`,
);
