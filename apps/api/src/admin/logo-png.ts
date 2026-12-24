import { Resvg } from '@resvg/resvg-js';
import { readStoredLogo, type StoredLogo } from './branding-logo';

/** PNG für den Briefbogen. SVG und WebP werden gerastert. */
export async function logoPng(dir: string): Promise<Buffer | null> {
  const stored = await readStoredLogo(dir);
  if (!stored) return null;
  return storedLogoPng(stored);
}

export function storedLogoPng(stored: StoredLogo): Buffer {
  if (stored.kind === 'png') return stored.bytes;
  return rasterLogo(stored.bytes, stored.kind);
}

function rasterLogo(bytes: Buffer, kind: 'svg' | 'webp'): Buffer {
  const svg =
    kind === 'svg'
      ? bytes
      : Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="160"><image width="480" height="160" href="data:image/webp;base64,${bytes.toString('base64')}" preserveAspectRatio="xMidYMid meet"/></svg>`,
        );
  const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: 480 } });
  return Buffer.from(resvg.render().asPng());
}
