import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DOCUMENT_MAX_BYTES } from '@hp/shared';
import {
  attachmentDisposition,
  detectDocument,
  documentBytesError,
  documentTitleError,
  inlineDisposition,
  inlinePdfName,
  pathInside,
} from './document-rules';

describe('Dokumentregeln', () => {
  it('erkennt PDF, PNG, JPEG, Text und Markdown und lehnt anderes ab', () => {
    assert.equal(detectDocument(Buffer.from('%PDF-1.4'))?.mime, 'application/pdf');
    assert.equal(
      detectDocument(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))?.extension,
      '.png',
    );
    assert.equal(detectDocument(Buffer.from([0xff, 0xd8, 0xff, 0xd9]))?.mime, 'image/jpeg');
    assert.equal(
      detectDocument(Buffer.from('Hallo'), 'notiz.txt')?.mime,
      'text/plain; charset=utf-8',
    );
    assert.equal(detectDocument(Buffer.from('# Titel'), 'notiz.md')?.extension, '.md');
    assert.equal(detectDocument(Buffer.from('Hallo')), null);
    assert.equal(detectDocument(Buffer.from([0x00, 0x01]), 'notiz.txt'), null);
    assert.match(documentBytesError(Buffer.alloc(0)) ?? '', /fehlt/);
    assert.match(documentBytesError(Buffer.alloc(DOCUMENT_MAX_BYTES + 1)) ?? '', /zu groß/);
  });

  it('prüft den Titel und den Speicherort', () => {
    assert.equal(documentTitleError('  Befund '), null);
    assert.match(documentTitleError('   ') ?? '', /fehlt/);
    assert.match(documentTitleError('a'.repeat(201)) ?? '', /zu lang/);
    assert.equal(pathInside('/documents', '/documents/4/a.pdf'), true);
    assert.equal(pathInside('/documents', '/documents'), true);
    assert.equal(pathInside('/documents', '/invoices/a.pdf'), false);
    assert.equal(pathInside('/documents', '/documents-other/a.pdf'), false);
    assert.match(attachmentDisposition('Befund "A".pdf'), /filename="Befund A.pdf"/);
    assert.match(inlineDisposition('notiz.md'), /^inline;/);
  });

  it('bildet den Dateinamen der PDF-Ansicht aus dem Titel', () => {
    assert.equal(inlinePdfName('Befund März'), 'Befund März.pdf');
    assert.equal(inlinePdfName('Labor.PDF'), 'Labor.pdf');
    assert.equal(inlinePdfName('a/b: "c"\r\n'), 'a b c.pdf');
    assert.equal(inlinePdfName(' / '), 'dokument.pdf');
    assert.match(inlineDisposition(inlinePdfName('x'.repeat(200))), /x\.pdf"/);
  });
});
