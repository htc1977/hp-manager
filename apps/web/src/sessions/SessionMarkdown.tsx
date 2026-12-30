import Markdown from 'react-markdown';
import { remarkKeepLineBreaks } from '../editor/line-breaks';

const KEEP_BREAKS = [remarkKeepLineBreaks];

/** Markdown ohne HTML und ohne Bilder. Links bleiben http, https oder mailto. */
export function SessionMarkdown({
  content,
  keepBreaks = false,
}: {
  content: string;
  keepBreaks?: boolean;
}) {
  return (
    <div className="markdown">
      <Markdown
        skipHtml
        remarkPlugins={keepBreaks ? KEEP_BREAKS : undefined}
        disallowedElements={['img']}
        unwrapDisallowed
        components={{
          a: ({ href, children }) =>
            href ? (
              <a href={href} rel="noreferrer noopener" target="_blank">
                {children}
              </a>
            ) : (
              <span>{children}</span>
            ),
        }}
      >
        {content}
      </Markdown>
    </div>
  );
}
