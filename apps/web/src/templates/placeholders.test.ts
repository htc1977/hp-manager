import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DOCUMENT_TEMPLATE_PLACEHOLDERS, defaultEditorFormats } from '@hp/shared';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { changeContent, contentToSave, openContent } from '../editor/editor-content';
import { editorSupports, plainLineBreaks } from '../editor/editor-markdown';
import { keepLineBreaks, type MarkdownNode } from '../editor/line-breaks';
import { NO_INSERTS, PRESCRIPTION_INSERTS, TEMPLATE_INSERTS } from './placeholders';

describe('Platzhalter im Editor', () => {
  it('bietet im Vorlagenformular alle Platzhalter mit Beschriftung an', () => {
    assert.deepEqual(
      TEMPLATE_INSERTS.map((item) => item.value),
      [...DOCUMENT_TEMPLATE_PLACEHOLDERS],
    );
    assert.ok(TEMPLATE_INSERTS.every((item) => item.label.length > 0));
  });

  it('lässt {{text}} im Rezept ohne Vorlage weg und bietet im Zusatztext keine an', () => {
    assert.equal(PRESCRIPTION_INSERTS.length, TEMPLATE_INSERTS.length - 1);
    assert.ok(PRESCRIPTION_INSERTS.every((item) => item.value !== '{{text}}'));
    assert.equal(NO_INSERTS.length, 0);
  });

  it('erhält Platzhalter und Zeilenumbrüche beim Laden und Speichern', () => {
    const source = TEMPLATE_INSERTS.map((item) => item.value).join('\n');
    assert.equal(editorSupports(source), true);
    const tree: MarkdownNode = fromMarkdown(source);
    keepLineBreaks(tree);
    plainLineBreaks(tree);
    assert.deepEqual(tree.children?.[0]?.children, [{ type: 'text', value: source }]);
  });

  it('öffnet maskierten Bestand im Editor und speichert ihn unverändert', () => {
    const masked = '\\# Roh \\*\\*roh\\*\\*\n1\\. Mai\n\\> kein Zitat\n\\<b> \\`x\\`';
    assert.equal(editorSupports(masked), true);
    assert.equal(contentToSave(changeContent(openContent(masked), 'anders', true)), masked);
  });

  it('erlaubt für Vorlagen ohne Festlegung alle Formate', () => {
    assert.equal(defaultEditorFormats('vorlagen').length, 5);
  });
});
