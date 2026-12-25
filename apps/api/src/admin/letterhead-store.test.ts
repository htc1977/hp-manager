import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  classifyLetterhead,
  letterheadDir,
  readLetterhead,
  saveLetterhead,
} from './letterhead-store';

const svg = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm"><rect width="100%" height="40" fill="#c41e3a"/></svg>',
);

describe('Briefbogen-Dateien', () => {
  it('erkennt SVG und PDF und lehnt Skript und Fremdformat ab', () => {
    assert.equal(classifyLetterhead(svg), 'svg');
    assert.equal(
      classifyLetterhead(
        Buffer.from(
          '<?xml version="1.0" encoding="UTF-8" standalone="no"?><svg xmlns="http://www.w3.org/2000/svg" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd"></svg>',
        ),
      ),
      'svg',
    );
    assert.equal(classifyLetterhead(Buffer.from('%PDF-1.4\n')), 'pdf');
    assert.equal(classifyLetterhead(Buffer.from('kein bogen')), null);
    assert.equal(
      classifyLetterhead(
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script></script></svg>'),
      ),
      null,
    );
  });

  it('legt den Bogen unter dem Datenverzeichnis ab', async () => {
    const root = mkdtempSync(join(tmpdir(), 'hp-letterhead-'));
    try {
      const dir = letterheadDir(root);
      await saveLetterhead(dir, 'letterhead-first', svg);
      const stored = await readLetterhead(dir, 'letterhead-first');
      assert.equal(stored?.kind, 'svg');
      assert.equal(readFileSync(join(dir, 'letterhead-first.svg')).equals(svg), true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
