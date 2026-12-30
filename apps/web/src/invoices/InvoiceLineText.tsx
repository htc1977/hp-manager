import Markdown from 'react-markdown';
import { remarkKeepLineBreaks } from '../editor/line-breaks';

const KEEP_BREAKS = [remarkKeepLineBreaks];

/** Tabellenzelle mit dem Positionstext. Früher ausgestellte Positionen bleiben reiner Text. */
export function InvoiceLineText({ text, markdown }: { text: string; markdown: boolean }) {
  if (!markdown)
    return (
      <td className="pre card-block" data-label="Text">
        {text}
      </td>
    );
  return (
    <td className="line-text card-block" data-label="Text">
      <div className="markdown compact">
        <Markdown
          remarkPlugins={KEEP_BREAKS}
          disallowedElements={['a', 'pre', 'code', 'blockquote', 'hr']}
          unwrapDisallowed
          components={{ img: ({ alt }) => (alt ? <span>{alt}</span> : null) }}
        >
          {text}
        </Markdown>
      </div>
    </td>
  );
}
