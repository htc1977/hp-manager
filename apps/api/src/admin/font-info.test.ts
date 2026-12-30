import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { parseFontFace } from './font-info';

describe('Schriftdatei', () => {
  it('liest Familie und Schnitt aus Liberation Sans', () => {
    const regular = parseFontFace(
      readFileSync('/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf'),
    );
    const bold = parseFontFace(
      readFileSync('/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'),
    );
    assert.equal(regular?.family, 'Liberation Sans');
    assert.equal(regular?.style, 'regular');
    assert.equal(bold?.style, 'bold');
    assert.equal(regular?.faceName, 'Regular');
    assert.equal(bold?.faceName, 'Bold');
  });

  it('lehnt eine Datei ohne Schriftkopf ab', () => {
    assert.equal(parseFontFace(Buffer.from('keine schrift')), null);
  });
});
