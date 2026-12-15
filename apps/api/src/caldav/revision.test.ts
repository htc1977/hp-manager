import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { revisionDiffers } from './revision';

const local = {
  etag: '"abc"',
  sequence: 2,
  lastModified: new Date('2026-12-20T09:00:00.000Z'),
};

describe('Revision', () => {
  it('erkennt ein abweichendes etag', () => {
    assert.equal(revisionDiffers(local, { ...local, etag: '"neu"' }), true);
  });

  it('behandelt ein schwaches etag mit gleichem Wert als unverändert', () => {
    assert.equal(
      revisionDiffers(local, { etag: 'W/"abc"', sequence: 9, lastModified: null }),
      false,
    );
  });

  it('weicht ohne etag auf SEQUENCE und Last-Modified aus', () => {
    const bare = { etag: null, sequence: 2, lastModified: local.lastModified };
    assert.equal(revisionDiffers(bare, { ...bare, sequence: 3 }), true);
    assert.equal(
      revisionDiffers(bare, {
        etag: null,
        sequence: 2,
        lastModified: new Date(local.lastModified.getTime() + 500),
      }),
      false,
    );
    assert.equal(
      revisionDiffers(bare, {
        etag: null,
        sequence: 2,
        lastModified: new Date(local.lastModified.getTime() + 5000),
      }),
      true,
    );
  });
});
