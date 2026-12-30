import { useState } from 'react';
import { isTooLong } from './editor-content';

export type EditorFieldProps = {
  maxLength: number;
  label?: string;
  compact?: boolean;
  acceptedProposal?: string;
  onChange?: (content: string) => void;
};

export function TooLong({
  content,
  maxLength,
  acceptedProposal,
}: Pick<EditorFieldProps, 'maxLength' | 'acceptedProposal'> & { content: string }) {
  if (!isTooLong(content, maxLength, acceptedProposal)) return null;
  return <p className="banner error">Der Inhalt ist zu lang (höchstens {maxLength} Zeichen).</p>;
}

export function MarkdownFallback({
  initial,
  maxLength,
  hint,
  label = 'Inhalt',
  compact = false,
  acceptedProposal,
  onChange,
}: EditorFieldProps & { initial: string; hint: string }) {
  const [content, setContent] = useState(initial);
  return (
    <>
      <textarea
        name="content"
        aria-label={label}
        rows={compact ? 3 : 12}
        // Im kompakten Feld meldet der Hinweis die Überschreitung, statt Eingaben abzuschneiden.
        maxLength={compact ? undefined : maxLength}
        defaultValue={initial}
        onChange={(event) => {
          setContent(event.target.value);
          onChange?.(event.target.value);
        }}
      />
      <p className="field-help">{hint}</p>
      {compact ? (
        <TooLong content={content} maxLength={maxLength} acceptedProposal={acceptedProposal} />
      ) : null}
    </>
  );
}
