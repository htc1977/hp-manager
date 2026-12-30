export function MarkdownFallback({
  initial,
  maxLength,
  hint,
  onChange,
}: {
  initial: string;
  maxLength: number;
  hint: string;
  onChange?: (content: string) => void;
}) {
  return (
    <>
      <textarea
        name="content"
        aria-label="Inhalt"
        rows={12}
        maxLength={maxLength}
        defaultValue={initial}
        onChange={(event) => onChange?.(event.target.value)}
      />
      <p className="field-help">{hint}</p>
    </>
  );
}
