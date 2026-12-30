import { Component, Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import type { EditorArea, EditorConfig, EditorFormat } from '@hp/shared';
import { api } from '../api';
import { FieldLabel, FieldProxy } from '../components/validated-form';
import { MISSING_MESSAGE } from '../components/validation';
import { MarkdownFallback, type InsertItem } from './MarkdownFallback';

const loadEditor = () => import('./RichMarkdownEditor');
const RichMarkdownEditor = lazy(loadEditor);

const LOAD_ERROR =
  'Der Editor konnte nicht geladen werden. Der Inhalt lässt sich hier als Markdown bearbeiten.';

let pendingConfig: Promise<EditorConfig> | null = null;

/** Mehrere Editoren auf einer Seite teilen sich eine laufende Abfrage. */
function loadConfig(): Promise<EditorConfig> {
  pendingConfig ??= api<EditorConfig>('/api/editor-config').finally(() => {
    pendingConfig = null;
  });
  return pendingConfig;
}

/** Gemeinsames Feld „Inhalt“ für Markdown. Der Editor selbst wird erst hier nachgeladen. */
export function MarkdownEditor({
  area,
  initial = '',
  maxLength,
  className,
  label = 'Inhalt',
  accessibleLabel = label,
  compact = false,
  acceptedProposal,
  content,
  inserts,
  onChange,
}: {
  area: EditorArea;
  initial?: string;
  maxLength: number;
  className: string;
  label?: string;
  accessibleLabel?: string;
  /** Niedrige Darstellung für mehrere Felder untereinander. */
  compact?: boolean;
  /** Text, der auch über der Grenze gilt, solange er unverändert ist. */
  acceptedProposal?: string;
  /** Aktueller Inhalt eines Pflichtfelds. Ohne Angabe gilt das Feld nicht als Pflicht. */
  content?: string;
  /** Einträge für das Menü „Platzhalter“. Mit Angabe wird zu langer Text nie abgeschnitten. */
  inserts?: readonly InsertItem[];
  onChange?: (content: string) => void;
}) {
  const field = { maxLength, compact, acceptedProposal, label: accessibleLabel, inserts, onChange };
  const [formats, setFormats] = useState<EditorFormat[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    loadEditor().catch(() => setFailed(true));
    loadConfig()
      .then((config) => {
        if (active) setFormats(config[area]);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [area]);

  const fallback = <MarkdownFallback initial={initial} hint={LOAD_ERROR} {...field} />;
  const loading = (
    <>
      <input type="hidden" name="content" value={initial} />
      <p className="muted editor-loading">Editor wird geladen …</p>
    </>
  );

  return (
    <div
      className={`${className} editor-field${compact ? ' compact' : ''}`}
      role="group"
      aria-label={accessibleLabel}
      data-field={content === undefined ? undefined : ''}
    >
      <span className="editor-label">
        <FieldLabel required={content !== undefined}>{label}</FieldLabel>
      </span>
      {content === undefined ? null : (
        <FieldProxy error={content.trim() ? null : MISSING_MESSAGE} />
      )}
      {failed ? (
        fallback
      ) : formats === null ? (
        loading
      ) : (
        <EditorBoundary fallback={fallback}>
          <Suspense fallback={loading}>
            <RichMarkdownEditor initial={initial} formats={formats} {...field} />
          </Suspense>
        </EditorBoundary>
      )}
    </div>
  );
}

class EditorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
