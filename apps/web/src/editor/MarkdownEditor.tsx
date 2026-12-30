import { Component, Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import type { EditorArea, EditorConfig, EditorFormat } from '@hp/shared';
import { api } from '../api';
import { MarkdownFallback } from './MarkdownFallback';

const loadEditor = () => import('./RichMarkdownEditor');
const RichMarkdownEditor = lazy(loadEditor);

const LOAD_ERROR =
  'Der Editor konnte nicht geladen werden. Der Inhalt lässt sich hier als Markdown bearbeiten.';

/** Gemeinsames Feld „Inhalt“ für Markdown. Der Editor selbst wird erst hier nachgeladen. */
export function MarkdownEditor({
  area,
  initial = '',
  maxLength,
  className,
  onChange,
}: {
  area: EditorArea;
  initial?: string;
  maxLength: number;
  className: string;
  onChange?: (content: string) => void;
}) {
  const [formats, setFormats] = useState<EditorFormat[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    loadEditor().catch(() => setFailed(true));
    api<EditorConfig>('/api/editor-config', { signal: controller.signal })
      .then((config) => setFormats(config[area]))
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setFailed(true);
      });
    return () => controller.abort();
  }, [area]);

  const fallback = (
    <MarkdownFallback
      initial={initial}
      maxLength={maxLength}
      hint={LOAD_ERROR}
      onChange={onChange}
    />
  );
  const loading = (
    <>
      <input type="hidden" name="content" value={initial} />
      <p className="muted editor-loading">Editor wird geladen …</p>
    </>
  );

  return (
    <div className={`${className} editor-field`} role="group" aria-label="Inhalt">
      <span className="editor-label">Inhalt</span>
      {failed ? (
        fallback
      ) : formats === null ? (
        loading
      ) : (
        <EditorBoundary fallback={fallback}>
          <Suspense fallback={loading}>
            <RichMarkdownEditor
              initial={initial}
              formats={formats}
              maxLength={maxLength}
              onChange={onChange}
            />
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
