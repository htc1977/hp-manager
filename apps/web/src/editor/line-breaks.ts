export type MarkdownNode = {
  type: string;
  value?: string;
  children?: MarkdownNode[];
};

/** Macht aus einfachen Zeilenumbrüchen in Textknoten echte Umbrüche. Code bleibt unberührt. */
export function keepLineBreaks(node: MarkdownNode): void {
  if (!node.children) return;
  node.children = node.children.flatMap((child) => {
    if (child.type !== 'text' || child.value === undefined || !/[\r\n]/.test(child.value)) {
      keepLineBreaks(child);
      return [child];
    }
    return child.value
      .split(/[ \t]*(?:\r\n?|\n)[ \t]*/)
      .flatMap((value, index) => [
        ...(index > 0 ? [{ type: 'break' }] : []),
        ...(value ? [{ type: 'text', value }] : []),
      ]);
  });
}

/** Remark-Plugin für die Ansicht. */
export function remarkKeepLineBreaks() {
  return (tree: MarkdownNode) => keepLineBreaks(tree);
}
