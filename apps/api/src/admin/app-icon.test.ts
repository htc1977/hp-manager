import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { Resvg } from '@resvg/resvg-js';
import {
  detectIcon,
  readIconInfo,
  readPublicIcon,
  removeAppIcon,
  writeAppIcon,
  writeIconsFromLogo,
} from './app-icon';

const squareSvg = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#8a5a2a"/></svg>',
);

describe('App-Icon', () => {
  it('erkennt quadratische Bilder und lehnt Skript und ungleiche Seiten ab', async () => {
    assert.equal(detectIcon(squareSvg), 'svg');
    assert.equal(
      detectIcon(
        Buffer.from(
          '<?xml version="1.0" encoding="UTF-8" standalone="no"?><svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="64" height="64" viewBox="0 0 64 64"></svg>',
        ),
      ),
      'svg',
    );
    assert.equal(detectIcon(Buffer.from('<svg><script>alert(1)</script></svg>')), null);
    const wide = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20" viewBox="0 0 40 20"></svg>',
    );
    const root = await mkdtemp(join(tmpdir(), 'hp-icon-'));
    await assert.rejects(writeAppIcon(root, wide), /quadratisch/);
  });

  it('behält das Original, erzeugt die Ableitungen und lässt das Logo stehen', async () => {
    const root = await mkdtemp(join(tmpdir(), 'hp-icon-'));
    await writeFile(join(root, 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    assert.equal(await writeAppIcon(root, squareSvg), 'svg');
    const stored = await readIconInfo(root);
    assert.equal(stored?.kind, 'svg');
    assert.equal(stored?.fromLogo, false);
    assert.equal((await readFile(join(root, 'icon-original.svg'))).equals(squareSvg), true);
    const png = await readFile(join(root, 'icon-192.png'));
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16), 192);
    assert.equal(png.readUInt32BE(20), 192);
    const ico = await readFile(join(root, 'favicon.ico'));
    assert.equal(ico.readUInt16LE(0), 0);
    assert.equal(ico.readUInt16LE(2), 1);
    assert.equal(ico.readUInt16LE(4), 3);
    const svg = await readPublicIcon(root, 'favicon.svg');
    assert.equal(svg.status, 'file');
    const logo = await readFile(join(root, 'logo.svg'), 'utf8');
    assert.match(logo, /<svg/);
    assert.equal(await removeAppIcon(root), true);
    assert.equal(await readIconInfo(root), null);
    assert.equal(await readFile(join(root, 'logo.svg'), 'utf8'), logo);
    await assert.rejects(readFile(join(root, 'favicon.ico')));
    await assert.rejects(readFile(join(root, 'icon-original.svg')));
  });

  it('lehnt ein nicht quadratisches PNG ab und liefert für Raster kein SVG', async () => {
    const root = await mkdtemp(join(tmpdir(), 'hp-icon-'));
    const wide = Buffer.from(
      new Resvg(
        '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="#000"/></svg>',
      )
        .render()
        .asPng(),
    );
    await assert.rejects(writeAppIcon(root, wide), /quadratisch/);
    const square = Buffer.from(new Resvg(squareSvg).render().asPng());
    assert.equal(await writeAppIcon(root, square), 'png');
    assert.equal((await readFile(join(root, 'icon-original.png'))).equals(square), true);
    assert.equal((await readPublicIcon(root, 'favicon.svg')).status, 'suppress');
    const tab = await readPublicIcon(root, 'favicon.ico');
    assert.equal(tab.status, 'file');
  });

  it('erzeugt quadratische Icons aus einem breiten Logo und behält das Original', async () => {
    const root = await mkdtemp(join(tmpdir(), 'hp-icon-logo-'));
    const wide = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="32" viewBox="0 0 80 32"><rect width="80" height="32" fill="#8a5a2a"/></svg>',
    );
    await writeFile(join(root, 'logo.svg'), wide);
    await writeIconsFromLogo(root, wide, 'svg');
    const stored = await readIconInfo(root);
    assert.equal(stored?.fromLogo, true);
    const png = await readFile(join(root, 'icon-192.png'));
    assert.equal(png.readUInt32BE(16), 192);
    assert.equal(png.readUInt32BE(20), 192);
    assert.equal((await readFile(join(root, 'logo.svg'))).equals(wide), true);
    await assert.rejects(readFile(join(root, 'icon-original.svg')));
  });

  it('wandelt quadratisches JPEG und WebP in PNG-Ableitungen', async () => {
    const root = await mkdtemp(join(tmpdir(), 'hp-icon-'));
    const jpeg = Buffer.from(
      '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
      'base64',
    );
    const webp = Buffer.from(
      'UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=',
      'base64',
    );
    assert.equal(detectIcon(jpeg), 'jpeg');
    assert.equal(await writeAppIcon(root, jpeg), 'jpeg');
    assert.equal((await readFile(join(root, 'icon-32.png'))).readUInt32BE(16), 32);
    assert.equal(detectIcon(webp), 'webp');
    assert.equal(await writeAppIcon(root, webp), 'webp');
    assert.equal((await readFile(join(root, 'icon-original.webp'))).equals(webp), true);
    await assert.rejects(readFile(join(root, 'icon-original.jpg')));
  });
});
