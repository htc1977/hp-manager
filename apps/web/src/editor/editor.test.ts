import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { changeContent, contentToSave, openContent } from './editor-content';
import { editorSupports, plainLineBreaks } from './editor-markdown';
import { keepLineBreaks, type MarkdownNode } from './line-breaks';

describe('Speichern ohne Änderung', () => {
  const original = 'Befund\n======\n\n* eins\n* zwei\n\n__fett__ und _kursiv_  \nweiter';
  const normalized = '# Befund\n\n- eins\n- zwei\n\n**fett** und *kursiv*\nweiter';

  it('behält den Ausgangstext vor dem Laden des Editors', () => {
    assert.equal(contentToSave(openContent(original)), original);
  });

  it('übernimmt die Umschreibung beim Öffnen nicht', () => {
    const opened = changeContent(openContent(original), normalized, true);
    assert.equal(contentToSave(opened), original);
    assert.equal(contentToSave(changeContent(opened, `${normalized}\n`, false)), original);
  });

  it('speichert Änderungen und nach Rückgängig wieder den Ausgangstext', () => {
    const opened = changeContent(openContent(original), normalized, true);
    const changed = changeContent(opened, `${normalized}!`, false);
    assert.equal(contentToSave(changed), `${normalized}!`);
    assert.equal(contentToSave(changeContent(changed, normalized, false)), original);
  });

  it('speichert neuen Inhalt', () => {
    const opened = changeContent(openContent(''), '', true);
    assert.equal(contentToSave(opened), '');
    assert.equal(contentToSave(changeContent(opened, '**Neu**', false)), '**Neu**');
  });
});

describe('Markdown im Editor', () => {
  it('erkennt Inhalt, den der Editor nicht darstellen kann', () => {
    assert.equal(editorSupports('# A\n\n- **b** *c*\n  1. d\n\n[e](https://example.org)'), true);
    assert.equal(editorSupports(''), true);
    for (const text of ['> Zitat', '---', '`code`', '```\nx\n```', '![a](b.png)', 'a <b>c</b>']) {
      assert.equal(editorSupports(text), false, text);
    }
  });

  it('macht einfache Zeilenumbrüche sichtbar und lässt Code unverändert', () => {
    const tree: MarkdownNode = fromMarkdown('eins\n**zwei\ndrei**\n\n```\na\nb\n```');
    keepLineBreaks(tree);
    const [first, second, third] = tree.children?.[0]?.children ?? [];
    assert.equal(first?.value, 'eins');
    assert.equal(second?.type, 'break');
    assert.deepEqual(
      third?.children?.map((child) => child.type),
      ['text', 'break', 'text'],
    );
    assert.equal(tree.children?.[1]?.value, 'a\nb');
  });

  it('schreibt Umbrüche als einfache Zeilenumbrüche', () => {
    const tree: MarkdownNode = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            { type: 'break' },
            { type: 'text', value: 'eins ' },
            { type: 'break' },
            { type: 'text', value: 'zwei' },
            { type: 'text', value: '\n' },
          ],
        },
        {
          type: 'heading',
          children: [{ type: 'text', value: 'a' }, { type: 'break' }, { type: 'text', value: 'b' }],
        },
      ],
    };
    plainLineBreaks(tree);
    assert.deepEqual(tree.children?.[0]?.children, [{ type: 'text', value: 'eins\nzwei' }]);
    assert.deepEqual(tree.children?.[1]?.children, [{ type: 'text', value: 'a b' }]);
  });
});
