import { EDITOR_FORMATS, type EditorFormat } from '@hp/shared';
import type { List, ListItem, Paragraph, PhrasingContent, Root, RootContent } from 'mdast';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { toMarkdown, type Options } from 'mdast-util-to-markdown';

/** Abschnitt mit einheitlicher Auszeichnung. Ein Zeilenumbruch steht als „\n“ im Text. */
export type MarkdownRun = { text: string; bold: boolean; italic: boolean };

/** Ein Block in Lesereihenfolge. Listen sind flach mit ihrer Verschachtelungstiefe. */
export type MarkdownBlock = {
  runs: MarkdownRun[];
  /** Ebene der Überschrift oder 0 für normalen Text. */
  heading: number;
  /** Verschachtelungstiefe in Listen, 0 außerhalb. */
  depth: number;
  /** Listenpunkt vor der ersten Zeile, etwa „•“ oder „3.“. */
  marker: string | null;
  /** Abstand vor dem Block. */
  gap: 'none' | 'item' | 'block';
};

export const LIST_BULLET = '•';

const TO_MARKDOWN: Options = {
  bullet: '-',
  emphasis: '*',
  strong: '*',
  listItemIndent: 'one',
  fences: true,
};

const HTML_BREAK = /^<br\s*\/?>$/i;

/** Liest Markdown in Blöcke und Abschnitte. Einfache Zeilenumbrüche bleiben erhalten. */
export function parseMarkdown(markdown: string): MarkdownBlock[] {
  const source = normalize(markdown);
  const blocks: MarkdownBlock[] = [];
  collectBlocks(fromMarkdown(source).children, source, blocks, 0, 'block');
  const first = blocks[0];
  if (first) first.gap = 'none';
  return blocks;
}

/** Reiner Text ohne Markdown-Syntax, mit Zeilenumbrüchen und Listenpunkten. */
export function markdownToPlainText(markdown: string): string {
  return parseMarkdown(markdown)
    .map((block) => {
      const indent = '  '.repeat(Math.max(0, block.depth - 1));
      const lead = block.marker ? `${block.marker} ` : '';
      const rest = indent + ' '.repeat(lead.length || (block.depth > 0 ? 2 : 0));
      const text = block.runs
        .map((run) => run.text)
        .join('')
        .split('\n')
        .map((line, index) => (index === 0 ? `${indent}${lead}${line}` : `${rest}${line}`))
        .join('\n');
      return `${block.gap === 'block' ? '\n\n' : block.gap === 'item' ? '\n' : ''}${text}`;
    })
    .join('');
}

/** Maskiert reinen Text, sodass er in Markdown keine Formatierung erzeugt. */
export function escapeMarkdown(text: string): string {
  const children = literalParagraphs(normalize(text));
  return serialize({ type: 'root', children });
}

/**
 * Schreibt Markdown so um, dass nur die erlaubten Formate bleiben. Der Text bleibt vollständig.
 * Nicht erlaubte Überschriften werden fett, Links werden Text. Zitate, Code und HTML werden Text.
 */
export function restrictMarkdown(markdown: string, formats: readonly EditorFormat[]): string {
  const source = normalize(markdown);
  const context: Context = { source, formats: new Set(formats) };
  return serialize({
    type: 'root',
    children: restrictBlocks(fromMarkdown(source).children, context, false),
  });
}

/**
 * Baum mit allen Formaten des Editors. Zitate, Code und HTML sind darin Text.
 * Textknoten nehmen eingesetzte Werte wörtlich auf.
 */
export function markdownTree(markdown: string): Root {
  const source = normalize(markdown);
  const context: Context = { source, formats: new Set(EDITOR_FORMATS) };
  return { type: 'root', children: restrictBlocks(fromMarkdown(source).children, context, false) };
}

/** Baum aus reinem Text. */
export function literalTree(text: string): Root {
  return { type: 'root', children: literalParagraphs(normalize(text)) };
}

/**
 * Schreibt einen Baum als Markdown. Zeichen in Textknoten werden dabei maskiert. Lässt sich die
 * Auszeichnung so nicht verlustfrei schreiben, gilt eine strengere Schreibweise.
 */
export function treeToMarkdown(root: Root): string {
  const expected = JSON.stringify(blocksOf(root));
  const faithful = (markdown: string) => JSON.stringify(parseMarkdown(markdown)) === expected;
  const usual = serialize(root);
  if (faithful(usual)) return usual;
  const strict = toMarkdown(root, {
    ...TO_MARKDOWN,
    handlers: {
      paragraph: (node) => strictInline(node.children),
      heading: (node) => `${'#'.repeat(node.depth)} ${strictInline(node.children)}`,
    },
  }).trim();
  return faithful(strict) ? strict : usual;
}

function blocksOf(root: Root): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  collectBlocks(root.children, '', blocks, 0, 'block');
  const first = blocks[0];
  if (first) first.gap = 'none';
  return blocks;
}

/**
 * Maskiert jedes Satzzeichen und schreibt die Zeichen neben Auszeichnungen als Zeichenreferenz,
 * damit die Sternchen an jeder Stelle greifen. Links entfallen, sie erscheinen ohnehin als Text.
 */
function strictInline(nodes: PhrasingContent[]): string {
  const runs = trimRuns(collectRuns(nodes, false, false));
  const entity = (char: string) => `&#${char.codePointAt(0)};`;
  const write = (value: string) => {
    const chars = Array.from(value);
    return chars
      .map((char, index) => {
        if ((index === 0 || index === chars.length - 1) && !/\s/.test(char)) return entity(char);
        return /[!-/:-@[-`{-~]/.test(char) ? `\\${char}` : char;
      })
      .join('');
  };
  const italic = (run: MarkdownRun) => (run.italic ? `*${write(run.text)}*` : write(run.text));
  let result = '';
  for (let index = 0; index < runs.length; index += 1) {
    const run = runs[index] as MarkdownRun;
    if (!run.bold) {
      result += italic(run);
      continue;
    }
    let inner = italic(run);
    while (runs[index + 1]?.bold) inner += italic(runs[++index] as MarkdownRun);
    result += `**${inner}**`;
  }
  return result;
}

/**
 * Räumt Zeileninhalt auf: fasst Text zusammen, entfernt Leerraum am Rand und stellt ihn aus
 * fetten und kursiven Stellen heraus.
 */
export function tidyInline(nodes: PhrasingContent[], singleLine: boolean): PhrasingContent[] {
  return tidy(hoistSpace(nodes), singleLine);
}

function hoistSpace(nodes: PhrasingContent[]): PhrasingContent[] {
  return merge(nodes).flatMap((node): PhrasingContent[] => {
    if (node.type === 'link') return [{ ...node, children: merge(hoistSpace(node.children)) }];
    if (node.type !== 'strong' && node.type !== 'emphasis') return [node];
    const children = merge(hoistSpace(node.children));
    let lead = '';
    let trail = '';
    const first = children[0];
    if (first?.type === 'text') {
      lead = /^\s*/.exec(first.value)?.[0] ?? '';
      first.value = first.value.slice(lead.length);
    }
    const last = children[children.length - 1];
    if (last?.type === 'text') {
      const kept = last.value.trimEnd();
      trail = last.value.slice(kept.length);
      last.value = kept;
    }
    const inner = merge(children);
    return [
      { type: 'text', value: lead },
      ...(inner.length > 0 ? [{ ...node, children: inner }] : []),
      { type: 'text', value: trail },
    ];
  });
}

function normalize(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

function serialize(root: Root): string {
  return toMarkdown(root, TO_MARKDOWN).trim();
}

function sourceOf(node: RootContent, source: string): string {
  const start = node.position?.start.offset;
  const end = node.position?.end.offset;
  return start === undefined || end === undefined ? '' : source.slice(start, end);
}

// ---------------------------------------------------------------- Lesen

function collectBlocks(
  nodes: RootContent[],
  source: string,
  blocks: MarkdownBlock[],
  depth: number,
  gap: MarkdownBlock['gap'],
): void {
  for (const node of nodes) {
    const add = (runs: MarkdownRun[], heading = 0) => {
      const clean = trimRuns(runs);
      if (clean.length > 0) blocks.push({ runs: clean, heading, depth, marker: null, gap });
    };
    switch (node.type) {
      case 'paragraph':
        add(collectRuns(node.children, false, false));
        break;
      case 'heading':
        add(
          collectRuns(node.children, true, false).map((run) => ({
            ...run,
            text: run.text.replace(/\s*\n\s*/g, ' '),
          })),
          node.depth,
        );
        break;
      case 'blockquote':
        collectBlocks(node.children, source, blocks, depth, gap);
        break;
      case 'code':
      case 'html':
        add([{ text: literalLines(node.value), bold: false, italic: false }]);
        break;
      case 'definition':
        add([{ text: literalLines(sourceOf(node, source)), bold: false, italic: false }]);
        break;
      case 'list': {
        let opened = false;
        node.children.forEach((item, index) => {
          const start = blocks.length;
          collectBlocks(item.children, source, blocks, depth + 1, 'item');
          const first = blocks[start];
          if (!first) return;
          if (!opened) first.gap = gap;
          opened = true;
          const marker = node.ordered ? `${(node.start ?? 1) + index}.` : LIST_BULLET;
          if (first.marker === null) first.marker = marker;
          else {
            blocks.splice(start, 0, {
              runs: [],
              heading: 0,
              depth: depth + 1,
              marker,
              gap: first.gap,
            });
            first.gap = 'item';
          }
        });
        break;
      }
      default:
        break;
    }
  }
}

function collectRuns(nodes: PhrasingContent[], bold: boolean, italic: boolean): MarkdownRun[] {
  return nodes.flatMap((node): MarkdownRun[] => {
    switch (node.type) {
      case 'text':
      case 'inlineCode':
        return [{ text: node.value.replace(/[ \t]*\n[ \t]*/g, '\n'), bold, italic }];
      case 'html':
        return [{ text: HTML_BREAK.test(node.value) ? '\n' : node.value, bold, italic }];
      case 'break':
        return [{ text: '\n', bold, italic }];
      case 'strong':
        return collectRuns(node.children, true, italic);
      case 'emphasis':
        return collectRuns(node.children, bold, true);
      case 'link':
      case 'linkReference':
        return collectRuns(node.children, bold, italic);
      case 'image':
      case 'imageReference':
        return [{ text: node.alt ?? '', bold, italic }];
      default:
        return [];
    }
  });
}

/** Fasst gleiche Abschnitte zusammen und entfernt Leerraum am Rand. */
function trimRuns(runs: MarkdownRun[]): MarkdownRun[] {
  const merged: MarkdownRun[] = [];
  for (const run of runs) {
    if (run.text === '') continue;
    const last = merged[merged.length - 1];
    if (last && last.bold === run.bold && last.italic === run.italic) last.text += run.text;
    else merged.push({ ...run });
  }
  while (merged[0]) {
    merged[0].text = merged[0].text.trimStart();
    if (merged[0].text) break;
    merged.shift();
  }
  while (merged.length > 0) {
    const last = merged[merged.length - 1];
    if (!last) break;
    last.text = last.text.trimEnd();
    if (last.text) break;
    merged.pop();
  }
  return merged;
}

function literalLines(value: string): string {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join('\n');
}

// ---------------------------------------------------------------- Umschreiben

type Context = { source: string; formats: Set<EditorFormat> };

function literalParagraphs(value: string): Paragraph[] {
  return value
    .split(/\n[ \t]*\n/)
    .map(literalLines)
    .filter((text) => text.length > 0)
    .map((text) => ({ type: 'paragraph', children: [{ type: 'text', value: text }] }));
}

function restrictBlocks(nodes: RootContent[], context: Context, inList: boolean): RootContent[] {
  return nodes.flatMap((node): RootContent[] => {
    switch (node.type) {
      case 'paragraph':
        return paragraph(restrictInline(node.children, context, false));
      case 'heading': {
        const keep = context.formats.has('ueberschriften') && !inList && node.depth <= 3;
        const bold = !keep && context.formats.has('fett');
        const children = tidy(restrictInline(node.children, context, bold), true);
        if (children.length === 0) return [];
        if (keep) return [{ type: 'heading', depth: node.depth, children }];
        return paragraph(bold ? [{ type: 'strong', children }] : children);
      }
      case 'blockquote':
        return restrictBlocks(node.children, context, inList);
      case 'code':
      case 'html':
        return literalParagraphs(node.value);
      case 'definition':
        return literalParagraphs(sourceOf(node, context.source));
      case 'list': {
        if (!context.formats.has('listen')) {
          return restrictBlocks(
            node.children.flatMap((item) => item.children),
            context,
            inList,
          );
        }
        const items: ListItem[] = [];
        for (const item of node.children) {
          const children = restrictBlocks(item.children, context, true) as ListItem['children'];
          if (children.length > 0) items.push({ type: 'listItem', spread: false, children });
        }
        if (items.length === 0) return [];
        const list: List = {
          type: 'list',
          ordered: node.ordered ?? false,
          start: node.ordered ? (node.start ?? 1) : null,
          spread: false,
          children: items,
        };
        return [list];
      }
      default:
        return [];
    }
  });
}

function paragraph(children: PhrasingContent[]): Paragraph[] {
  const clean = tidy(children, false);
  return clean.length > 0 ? [{ type: 'paragraph', children: clean }] : [];
}

function restrictInline(
  nodes: PhrasingContent[],
  context: Context,
  inBold: boolean,
  inItalic = false,
): PhrasingContent[] {
  return nodes.flatMap((node): PhrasingContent[] => {
    switch (node.type) {
      case 'text':
      case 'inlineCode':
        return [{ type: 'text', value: node.value }];
      case 'html':
        return [{ type: 'text', value: HTML_BREAK.test(node.value) ? '\n' : node.value }];
      case 'break':
        return [{ type: 'text', value: '\n' }];
      case 'image':
      case 'imageReference':
        return [{ type: 'text', value: node.alt ?? '' }];
      case 'linkReference':
        return restrictInline(node.children, context, inBold, inItalic);
      case 'link':
        if (context.formats.has('links') && /^(?:https?:\/\/|mailto:)\S+$/i.test(node.url)) {
          return [
            {
              type: 'link',
              url: node.url,
              children: restrictInline(node.children, context, inBold, inItalic),
            },
          ];
        }
        return restrictInline(node.children, context, inBold, inItalic);
      case 'strong':
        if (inBold || !context.formats.has('fett')) {
          return restrictInline(node.children, context, inBold, inItalic);
        }
        return wrap('strong', restrictInline(node.children, context, true, inItalic));
      case 'emphasis':
        if (inItalic || !context.formats.has('kursiv')) {
          return restrictInline(node.children, context, inBold, inItalic);
        }
        return wrap('emphasis', restrictInline(node.children, context, inBold, true));
      default:
        return [];
    }
  });
}

function wrap(type: 'strong' | 'emphasis', children: PhrasingContent[]): PhrasingContent[] {
  const clean = merge(children);
  if (clean.length === 0) return [];
  if (clean.every((child) => child.type === 'text' && child.value.trim() === '')) return clean;
  return [{ type, children: clean }];
}

function merge(nodes: PhrasingContent[]): PhrasingContent[] {
  const merged: PhrasingContent[] = [];
  for (const node of nodes) {
    if (node.type === 'text' && node.value === '') continue;
    const last = merged[merged.length - 1];
    if (last?.type === 'text' && node.type === 'text') last.value += node.value;
    else if (
      last &&
      (last.type === 'strong' || last.type === 'emphasis') &&
      node.type === last.type
    ) {
      last.children = merge([...last.children, ...node.children]);
    } else merged.push(node.type === 'text' ? { ...node } : node);
  }
  return merged;
}

function tidy(nodes: PhrasingContent[], singleLine: boolean): PhrasingContent[] {
  const merged = merge(nodes);
  const visit = (list: PhrasingContent[]) => {
    for (const node of list) {
      if (node.type === 'text') {
        node.value = node.value.replace(/[ \t]*\n\s*/g, singleLine ? ' ' : '\n');
      } else if ('children' in node) visit(node.children);
    }
  };
  visit(merged);
  const first = merged[0];
  if (first?.type === 'text') first.value = first.value.trimStart();
  const last = merged[merged.length - 1];
  if (last?.type === 'text') last.value = last.value.trimEnd();
  return merged.filter((node) => node.type !== 'text' || node.value !== '');
}
