import type { EditorFormat } from '@hp/shared';
import {
  BOLD_ITALIC_STAR,
  BOLD_ITALIC_UNDERSCORE,
  BOLD_STAR,
  BOLD_UNDERSCORE,
  HEADING,
  ITALIC_STAR,
  ITALIC_UNDERSCORE,
  LINK,
  ORDERED_LIST,
  UNORDERED_LIST,
  registerMarkdownShortcuts,
  type TextMatchTransformer,
  type Transformer,
} from '@lexical/markdown';
import {
  IS_BOLD,
  IS_ITALIC,
  addExportVisitor$,
  addMdastExtension$,
  createRootEditorSubscription$,
  lexical,
  realmPlugin,
  syntaxExtensions$,
  usedLexicalNodes$,
} from '@mdxeditor/editor';
import { plainLineBreaks } from './editor-markdown';
import { keepLineBreaks, type MarkdownNode } from './line-breaks';

export const HEADING_LEVELS = [1, 2, 3] as const;

/** Dieselben Ziele, die die Ansicht als Link öffnet. */
export function isAllowedLink(url: string): boolean {
  return /^(?:https?:\/\/|mailto:)\S+$/i.test(url.trim());
}

function shortcuts(formats: readonly EditorFormat[]): Transformer[] {
  const has = (format: EditorFormat) => formats.includes(format);
  const list: Transformer[] = [];
  if (has('fett') && has('kursiv')) list.push(BOLD_ITALIC_STAR, BOLD_ITALIC_UNDERSCORE);
  if (has('fett')) list.push(BOLD_STAR, BOLD_UNDERSCORE);
  if (has('kursiv')) list.push(ITALIC_STAR, ITALIC_UNDERSCORE);
  if (has('ueberschriften')) list.push({ ...HEADING, regExp: /^(#{1,3})\s/ });
  if (has('listen')) list.push(ORDERED_LIST, UNORDERED_LIST);
  if (has('links')) {
    const link: TextMatchTransformer = {
      ...LINK,
      regExp: /\[([^[\]]+)\]\(((?:https?:\/\/|mailto:)[^\s()<>]+)\)$/,
      replace: (node, match) => {
        const groups: RegExpMatchArray = [match[0]];
        groups[1] = match[1];
        groups[3] = match[2];
        groups.index = match.index;
        groups.input = match.input;
        LINK.replace?.(node, groups);
      },
    };
    list.push(link);
  }
  return list;
}

/**
 * Läuft nach den Plugins von MDXEditor. Beschränkt Kürzel und Einfügen auf die erlaubten Formate
 * und erhält einfache Zeilenumbrüche.
 */
export const editorPlugin = realmPlugin<readonly EditorFormat[]>({
  init(realm, formats = []) {
    const has = (format: EditorFormat) => formats.includes(format);
    const textMask = (has('fett') ? IS_BOLD : 0) | (has('kursiv') ? IS_ITALIC : 0);
    const transformers = shortcuts(formats);

    // Durchgestrichen, Hervorhebung und Aufgabenlisten kennt die Ansicht nicht.
    realm.pub(syntaxExtensions$, []);
    realm.pub(addMdastExtension$, {
      transforms: [
        (tree) => {
          keepLineBreaks(tree as MarkdownNode);
        },
      ],
    });
    realm.pub(addExportVisitor$, {
      priority: 10,
      testLexicalNode: (node): node is lexical.LexicalNode => lexical.$isRootNode(node),
      visitLexicalNode: ({ lexicalNode, mdastParent, actions }) => {
        actions.visitChildren(lexicalNode, mdastParent);
        plainLineBreaks(mdastParent as MarkdownNode);
      },
    });

    realm.pub(createRootEditorSubscription$, (editor) => {
      const off = [
        editor.registerCommand(
          lexical.FORMAT_TEXT_COMMAND,
          (format) =>
            !((format === 'bold' && has('fett')) || (format === 'italic' && has('kursiv'))),
          lexical.COMMAND_PRIORITY_CRITICAL,
        ),
        editor.registerNodeTransform(lexical.TextNode, (node) => {
          if (node.getStyle() !== '') node.setStyle('');
          // Fett und kursiv aus dem Bestand bleiben erhalten; beim Einfügen gilt nur Erlaubtes.
          const mask = lexical.$hasUpdateTag(lexical.PASTE_TAG) ? textMask : IS_BOLD | IS_ITALIC;
          const format = node.getFormat();
          if ((format & ~mask) !== 0) node.setFormat(format & mask);
        }),
      ];
      if (transformers.length > 0) off.push(registerMarkdownShortcuts(editor, transformers));

      for (const klass of realm.getValue(usedLexicalNodes$)) {
        const type = klass.getType();
        const blocked =
          (type === 'heading' && !has('ueberschriften')) ||
          (type === 'list' && !has('listen')) ||
          (type === 'link' && !has('links'));
        if (!blocked) continue;
        off.push(
          editor.registerNodeTransform(klass, (node) => {
            if (!lexical.$hasUpdateTag(lexical.PASTE_TAG) || !lexical.$isElementNode(node)) return;
            if (type === 'heading') {
              node.replace(lexical.$createParagraphNode(), true);
            } else if (type === 'link') {
              for (const child of node.getChildren()) node.insertBefore(child);
              node.remove();
            } else {
              $flattenList(node);
            }
          }),
        );
      }
      return lexical.mergeRegister(...off);
    });
  },
});

function $flattenList(list: lexical.ElementNode): void {
  for (const item of list.getChildren()) {
    if (!lexical.$isElementNode(item)) continue;
    const paragraph = lexical.$createParagraphNode();
    list.insertBefore(paragraph);
    for (const child of item.getChildren()) {
      if (child.getType() === 'list' && lexical.$isElementNode(child)) {
        list.insertBefore(child);
        $flattenList(child);
      } else {
        paragraph.append(child);
      }
    }
    if (paragraph.isEmpty()) paragraph.remove();
  }
  list.remove();
}
