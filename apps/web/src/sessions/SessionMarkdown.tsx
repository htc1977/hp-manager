import Markdown from 'react-markdown';

/** Markdown ohne HTML und ohne Bilder. Links bleiben http, https oder mailto. */
export function SessionMarkdown({ content }: { content: string }) {
  return (
    <div className="markdown">
      <Markdown
        skipHtml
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
