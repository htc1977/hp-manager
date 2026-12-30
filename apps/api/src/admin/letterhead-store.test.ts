import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { PDFDocument } from 'pdf-lib';
import { underlayLetterhead } from '../documents/pdf-underlay';
import { samplePdf, underlayMarks } from './letterhead-pdf.test-helper';
import {
  classifyLetterhead,
  prepareLetterheadUpload,
  saveLetterheadUploads,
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

const slots = {
  selected: 'letterhead-first',
  first: 'letterhead-first',
  follow: 'letterhead-follow',
};

async function pageCount(bytes: Buffer): Promise<number> {
  return (await PDFDocument.load(bytes)).getPageCount();
}

describe('Mehrseitige PDF-Briefpapiere', () => {
  it('lässt einseitige PDFs und SVGs unverändert', async () => {
    const single = await samplePdf(1);
    assert.deepEqual(await prepareLetterheadUpload(single, slots, 'both'), [
      { slot: 'letterhead-first', bytes: single },
    ]);
    assert.deepEqual(await prepareLetterheadUpload(svg, slots, 'first'), [
      { slot: 'letterhead-first', bytes: svg },
    ]);
  });

  it('teilt in zwei einseitige Vektor-PDFs und ignoriert weitere Seiten', async () => {
    const entries = await prepareLetterheadUpload(await samplePdf(3), slots, 'both');
    assert.deepEqual(
      entries.map((entry) => entry.slot),
      ['letterhead-first', 'letterhead-follow'],
    );
    for (const [index, entry] of entries.entries()) {
      assert.equal(await pageCount(entry.bytes), 1);
      assert.equal(entry.bytes.includes('/Image'), false);
      const under = await underlayLetterhead(
        await samplePdf(1),
        { kind: 'pdf', bytes: entry.bytes },
        null,
        [500, 700],
      );
      assert.deepEqual(await underlayMarks(under), [[index + 1, 1]]);
    }
  });

  it('übernimmt nur die erste Seite für die gewählte Seite', async () => {
    const entries = await prepareLetterheadUpload(
      await samplePdf(2),
      { ...slots, selected: 'letterhead-follow' },
      'first',
    );
    assert.equal(entries.length, 1);
    assert.equal(entries[0]?.slot, 'letterhead-follow');
    assert.equal(await pageCount(entries[0]!.bytes), 1);
  });

  it('lehnt beschädigte und verschlüsselte PDFs verständlich ab', async () => {
    await assert.rejects(
      prepareLetterheadUpload(Buffer.from('%PDF-1.4\nkaputt'), slots, 'first'),
      /beschädigt/,
    );
    await assert.rejects(
      prepareLetterheadUpload(await samplePdf(2, true), slots, 'both'),
      /verschlüsselt/,
    );
  });

  it('speichert beide Seiten oder keine', async () => {
    const root = mkdtempSync(join(tmpdir(), 'hp-letterhead-'));
    try {
      const dir = letterheadDir(root);
      await saveLetterhead(dir, 'letterhead-first', svg);
      const entries = await prepareLetterheadUpload(await samplePdf(2), slots, 'both');
      await assert.rejects(
        saveLetterheadUploads(dir, [
          entries[0]!,
          { slot: 'letterhead-follow', bytes: Buffer.from('x') },
        ]),
      );
      assert.deepEqual(readdirSync(dir), ['letterhead-first.svg']);
      await assert.rejects(
        saveLetterheadUploads(dir, entries, async () => {
          throw new Error('Audit');
        }),
      );
      assert.deepEqual(readdirSync(dir), ['letterhead-first.svg']);
      assert.equal(readFileSync(join(dir, 'letterhead-first.svg')).equals(svg), true);
      await saveLetterheadUploads(dir, entries);
      assert.deepEqual(readdirSync(dir).sort(), ['letterhead-first.pdf', 'letterhead-follow.pdf']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
