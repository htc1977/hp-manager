import { useRef, useState } from 'react';
import { isTooLong } from './editor-content';

/** Eintrag im Menü zum Einfügen fester Texte, etwa Platzhalter. */
export type InsertItem = { value: string; label: string };

export type EditorFieldProps = {
  /** Einträge für das Menü „Platzhalter“ in der Werkzeugleiste. Ohne Einträge entfällt es. */
  inserts?: readonly InsertItem[];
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
  inserts,
  onChange,
}: EditorFieldProps & { initial: string; hint: string }) {
  const [content, setContent] = useState(initial);
  const area = useRef<HTMLTextAreaElement>(null);
  const menu = inserts && inserts.length > 0 ? inserts : null;
  return (
    <>
      {menu ? (
        <select
          className="editor-insert"
          aria-label="Platzhalter einfügen"
          value=""
          onChange={(event) => {
            const field = area.current;
            if (!field || !event.target.value) return;
            field.setRangeText(event.target.value, field.selectionStart, field.selectionEnd, 'end');
            setContent(field.value);
            onChange?.(field.value);
            field.focus();
          }}
        >
          <option value="">Platzhalter einfügen</option>
          {menu.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label} {item.value}
            </option>
          ))}
        </select>
      ) : null}
      <textarea
        ref={area}
        name="content"
        aria-label={label}
        rows={compact ? 3 : 12}
        // Im kompakten Feld meldet der Hinweis die Überschreitung, statt Eingaben abzuschneiden.
        maxLength={compact || inserts ? undefined : maxLength}
        defaultValue={initial}
        onChange={(event) => {
          setContent(event.target.value);
          onChange?.(event.target.value);
        }}
      />
      <p className="field-help">{hint}</p>
      {compact || inserts ? (
        <TooLong content={content} maxLength={maxLength} acceptedProposal={acceptedProposal} />
      ) : null}
    </>
  );
}
