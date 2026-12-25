import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  LOGO_BYTE_LIMIT,
  brandingDir,
  detectLogo,
  readStoredLogo,
  removeStoredLogo,
  writeStoredLogo,
} from './branding-logo';

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const webp = Buffer.from('UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=', 'base64');
const inkscapeLogo = fileURLToPath(new URL('./fixtures/Logo.svg', import.meta.url));

describe('detectLogo', () => {
  it('erkennt PNG, WebP und SVG ohne Skript', async () => {
    assert.equal(detectLogo(png), 'png');
    assert.equal(detectLogo(webp), 'webp');
    assert.equal(detectLogo(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), 'svg');
    assert.equal(detectLogo(await readFile(inkscapeLogo)), 'svg');
  });

  it('lehnt Skript, leere und zu große Dateien ab', () => {
    assert.equal(detectLogo(Buffer.from('<svg><script>alert(1)</script></svg>')), null);
    assert.equal(detectLogo(Buffer.from('<svg onload="alert(1)"></svg>')), null);
    assert.equal(detectLogo(Buffer.alloc(0)), null);
    assert.equal(detectLogo(Buffer.alloc(LOGO_BYTE_LIMIT + 1)), null);
  });
});

describe('brandingDir', () => {
  it('legt das Logo unter dem Datenverzeichnis ab', () => {
    assert.equal(brandingDir('/data'), '/data/branding');
  });
});

describe('writeStoredLogo', () => {
  it('ersetzt eine vorhandene Datei und lässt nur eine Endung liegen', async () => {
    const root = await mkdtemp(join(tmpdir(), 'hp-brand-'));
    try {
      assert.equal(await writeStoredLogo(root, png), 'png');
      assert.equal(await writeStoredLogo(root, webp), 'webp');
      const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
      assert.equal(await writeStoredLogo(root, svg), 'svg');
      assert.equal(await writeStoredLogo(root, await readFile(inkscapeLogo)), 'svg');
      const stored = await readStoredLogo(root);
      assert.equal(stored?.kind, 'svg');
      assert.equal(
        (await readFile(join(root, 'logo.svg'))).toString('utf8').includes('<svg'),
        true,
      );
      await assert.rejects(readFile(join(root, 'logo.png')));
      assert.equal(await removeStoredLogo(root), true);
      assert.equal(await readStoredLogo(root), null);
      assert.equal(await removeStoredLogo(root), false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
