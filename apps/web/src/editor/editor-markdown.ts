import { fromMarkdown } from 'mdast-util-from-markdown';
import type { MarkdownNode } from './line-breaks';

const SUPPORTED = new Set([
  'root',
  'paragraph',
  'heading',
  'list',
  'listItem',
  'text',
  'break',
  'strong',
  'emphasis',
  'link',
]);

/** Ob der Editor den Inhalt ohne Verlust darstellen kann. */
export function editorSupports(markdown: string): boolean {
  return supported(fromMarkdown(markdown.trim()));
}

function supported(node: MarkdownNode): boolean {
  if (!SUPPORTED.has(node.type)) return false;
  const children = node.children ?? [];
  if (node.type === 'listItem' && children.some((child) => child.type === 'heading')) return false;
  return children.every(supported);
}

/**
 * Schreibt Umbrüche als einfache Zeilenumbrüche in den Text. Umbrüche am Rand eines Absatzes
 * entfallen, in Überschriften werden sie zu Leerzeichen.
 */
export function plainLineBreaks(node: MarkdownNode, inHeading = false): void {
  if (!node.children) return;
  const heading = inHeading || node.type === 'heading';
  for (const child of node.children) plainLineBreaks(child, heading);
  if (!node.children.some((child) => child.type === 'break' || child.type === 'text')) return;

  const merged: MarkdownNode[] = [];
  for (const child of node.children) {
    const next =
      child.type === 'break'
        ? { type: 'text', value: heading ? ' ' : '\n' }
        : child.type === 'text' && heading
          ? { ...child, value: (child.value ?? '').replace(/\s*\n\s*/g, ' ') }
          : child;
    const last = merged[merged.length - 1];
    if (last?.type === 'text' && next.type === 'text') {
      merged[merged.length - 1] = { type: 'text', value: `${last.value}${next.value}` };
    } else {
      merged.push(next);
    }
  }
  for (const child of merged) {
    if (child.type === 'text' && child.value !== undefined) {
      child.value = child.value.replace(/[ \t]*\n[ \t]*/g, '\n');
    }
  }
  if (node.type === 'paragraph' || node.type === 'heading') {
    const first = merged[0];
    if (first?.type === 'text') first.value = first.value?.trimStart();
    const last = merged[merged.length - 1];
    if (last?.type === 'text') last.value = last.value?.trimEnd();
  }
  node.children = merged.filter((child) => child.type !== 'text' || child.value !== '');
}
