export function MarkdownFallback({
  initial,
  maxLength,
  hint,
}: {
  initial: string;
  maxLength: number;
  hint: string;
}) {
  return (
    <>
      <textarea
        name="content"
        aria-label="Inhalt"
        rows={12}
        maxLength={maxLength}
        defaultValue={initial}
      />
      <p className="field-help">{hint}</p>
    </>
  );
}
