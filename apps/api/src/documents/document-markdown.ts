import { templateUsesExtraText, type DocumentTextPreview } from '@hp/shared';
import type { ListItem, PhrasingContent, RootContent } from 'mdast';
import {
  escapeMarkdown,
  literalTree,
  markdownToPlainText,
  markdownTree,
  tidyInline,
  treeToMarkdown,
} from '../markdown/markdown';
import {
  PLACEHOLDER,
  fillTemplate,
  normalizeTemplateText,
  placeholderValues,
  type TemplateFillInput,
} from './document-template-rules';

export type StoredTemplateText = { body: string; bodyMarkdown: boolean };

/** Vorlagentext für den Editor. Reiner Text aus früheren Fassungen wird maskiert. */
export function editableTemplateBody(template: StoredTemplateText): string {
  return template.bodyMarkdown ? template.body : escapeMarkdown(template.body);
}

/** Was gespeichert wird. Unveränderter reiner Text bleibt reiner Text. */
export function templateBodyToStore(
  current: StoredTemplateText | null,
  submitted: string,
): StoredTemplateText {
  const body = normalizeTemplateText(submitted);
  if (current && !current.bodyMarkdown && body === editableTemplateBody(current)) {
    return { body: current.body, bodyMarkdown: false };
  }
  return { body, bodyMarkdown: true };
}

/** Ob Markdown sichtbaren Text enthält. */
export function hasVisibleText(markdown: string): boolean {
  return markdownToPlainText(markdown).trim().length > 0;
}

/**
 * Ersetzt die Platzhalter für ein Dokument. Eine Vorlage in reinem Text ergibt ohne Zusatztext
 * dasselbe wie bisher. Sonst ist das Ergebnis Markdown, in dem eingesetzte Werte maskiert sind.
 */
export function fillDocument(
  template: StoredTemplateText,
  input: TemplateFillInput,
): DocumentTextPreview {
  const extra = hasVisibleText(input.text) ? input.text.trim() : '';
  if (!template.bodyMarkdown && extra === '') {
    return { body: fillTemplate(template.body, { ...input, text: '' }), markdown: false };
  }
  const source = normalizeTemplateText(template.body);
  const blocks = template.bodyMarkdown
    ? markdownTree(source).children
    : literalTree(source).children;
  const fill: Fill = {
    values: placeholderValues(input, ''),
    extra: extra ? markdownTree(extra).children : [],
    used: false,
  };
  const children = fillBlocks(blocks, fill, false);
  if (!fill.used && !templateUsesExtraText(source)) children.push(...clone(fill.extra));
  return { body: treeToMarkdown({ type: 'root', children }), markdown: true };
}

type Fill = { values: Record<string, string>; extra: RootContent[]; used: boolean };

function clone<T>(value: T): T {
  return structuredClone(value);
}

function text(value: string): PhrasingContent {
  return { type: 'text', value };
}

function valueOf(fill: Fill, key: string): string | undefined {
  return Object.hasOwn(fill.values, key) ? fill.values[key] : undefined;
}

function fillBlocks(nodes: RootContent[], fill: Fill, inList: boolean): RootContent[] {
  return nodes.flatMap((node): RootContent[] => {
    switch (node.type) {
      case 'paragraph':
        return fillParagraph(node.children, fill, inList);
      case 'heading': {
        const children = tidyInline(fillInline(node.children, fill), true);
        return children.length > 0 ? [{ ...node, children }] : [];
      }
      case 'list': {
        const items: ListItem[] = [];
        for (const item of node.children) {
          const children = fillBlocks(item.children, fill, true) as ListItem['children'];
          if (children.length > 0) items.push({ ...item, children });
        }
        return items.length > 0 ? [{ ...node, children: items }] : [];
      }
      default:
        return [node];
    }
  });
}

/** Ersetzt innerhalb einer Zeile. Der Zusatztext fließt als Text ein. */
function fillInline(nodes: PhrasingContent[], fill: Fill): PhrasingContent[] {
  return nodes.flatMap((node): PhrasingContent[] => {
    switch (node.type) {
      case 'text': {
        const result: PhrasingContent[] = [];
        let last = 0;
        for (const match of node.value.matchAll(PLACEHOLDER)) {
          const key = match[1] ?? '';
          const value = valueOf(fill, key);
          if (value === undefined) continue;
          result.push(text(node.value.slice(last, match.index)));
          if (key === 'text') {
            fill.used = true;
            result.push(...flatten(fill.extra));
          } else result.push(text(value));
          last = match.index + match[0].length;
        }
        result.push(text(node.value.slice(last)));
        return result;
      }
      case 'strong':
      case 'emphasis':
      case 'link': {
        const children = fillInline(node.children, fill);
        if (children.every((child) => child.type === 'text' && child.value.trim() === '')) {
          return children;
        }
        const inner = node.type === 'link' ? children : unnest(children, node.type);
        return [{ ...node, children: inner }];
      }
      default:
        return [node];
    }
  });
}

/** Doppelte Auszeichnung ineinander entfällt. */
function unnest(nodes: PhrasingContent[], type: 'strong' | 'emphasis'): PhrasingContent[] {
  return nodes.flatMap((node): PhrasingContent[] => {
    if (node.type === type) return unnest(node.children, type);
    if (node.type === 'strong' || node.type === 'emphasis' || node.type === 'link') {
      return [{ ...node, children: unnest(node.children, type) }];
    }
    return [node];
  });
}

function flatten(blocks: RootContent[]): PhrasingContent[] {
  const lines: PhrasingContent[][] = [];
  const visit = (nodes: RootContent[], lead = '') => {
    for (const node of nodes) {
      if (node.type === 'paragraph' || node.type === 'heading') {
        lines.push([text(lead), ...clone(node.children)]);
        lead = '';
      } else if (node.type === 'list') {
        node.children.forEach((item, index) =>
          visit(item.children, node.ordered ? `${(node.start ?? 1) + index}. ` : '• '),
        );
      }
    }
  };
  visit(blocks);
  return lines.flatMap((line, index) => (index > 0 ? [text('\n'), ...line] : line));
}

function paragraphOf(nodes: PhrasingContent[]): RootContent[] {
  const children = tidyInline(nodes, false);
  return children.length > 0 ? [{ type: 'paragraph', children }] : [];
}

function fillParagraph(nodes: PhrasingContent[], fill: Fill, inList: boolean): RootContent[] {
  const [only] = fill.extra;
  const single = fill.extra.length === 1 && only?.type === 'paragraph' ? only : null;
  const result: RootContent[] = [];
  let open: PhrasingContent[] = [];

  for (const node of nodes) {
    if (node.type !== 'text' || fill.extra.length === 0) {
      open.push(...fillInline([node], fill));
      continue;
    }
    let last = 0;
    for (const match of node.value.matchAll(PLACEHOLDER)) {
      if (match[1] !== 'text') continue;
      fill.used = true;
      open.push(...fillInline([text(node.value.slice(last, match.index))], fill));
      last = match.index + match[0].length;
      if (single) {
        open.push(...clone(single.children));
        continue;
      }
      result.push(...paragraphOf(open));
      open = [];
      result.push(
        ...clone(fill.extra).map((block): RootContent =>
          inList && block.type === 'heading'
            ? { type: 'paragraph', children: [{ type: 'strong', children: block.children }] }
            : block,
        ),
      );
    }
    open.push(...fillInline([text(node.value.slice(last))], fill));
  }
  result.push(...paragraphOf(open));
  return result;
}
