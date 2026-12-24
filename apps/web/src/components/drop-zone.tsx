import { useState, type DragEvent } from 'react';

/** Ablagefläche statt eines Datei-Textfelds. */
export function DropZone({
  label,
  hint,
  accept,
  disabled,
  multiple = false,
  onFile,
  onFiles,
}: {
  label: string;
  hint: string;
  accept: string;
  disabled?: boolean;
  multiple?: boolean;
  onFile?: (file: File) => void;
  onFiles?: (files: File[]) => void;
}) {
  const [hot, setHot] = useState(false);

  function take(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (files.length === 0 || disabled) return;
    if (multiple) onFiles?.(files);
    else if (files[0]) onFile?.(files[0]);
  }

  return (
    <div
      className={hot ? 'drop-zone is-hot' : 'drop-zone'}
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setHot(true);
      }}
      onDragLeave={() => setHot(false)}
      onDrop={(event: DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        setHot(false);
        take(event.dataTransfer.files);
      }}
    >
      <span className="drop-zone-label">{label}</span>
      <span className="muted">{hint}</span>
      <label className="button ghost">
        {multiple ? 'Dateien auswählen' : 'Datei auswählen'}
        <input
          className="sr-only"
          type="file"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          onChange={(event) => {
            take(event.target.files);
            event.target.value = '';
          }}
        />
      </label>
    </div>
  );
}
