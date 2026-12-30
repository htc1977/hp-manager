import { useEffect, useState } from 'react';
import type { DocumentTextPreview } from '@hp/shared';
import Markdown from 'react-markdown';
import { ApiError, api } from '../api';
import { remarkKeepLineBreaks } from '../editor/line-breaks';

const KEEP_BREAKS = [remarkKeepLineBreaks];
const DELAY_MS = 250;

/** Ersetzter Text vor dem Erzeugen. Er entsteht wie der Text der PDF. */
export function TemplateTextPreview({
  patientId,
  templateId,
  text,
}: {
  patientId: number;
  templateId: number;
  text: string;
}) {
  const [preview, setPreview] = useState<(DocumentTextPreview & { templateId: number }) | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      api<DocumentTextPreview>(`/api/patients/${patientId}/documents/from-template/text-preview`, {
        method: 'POST',
        body: JSON.stringify({ templateId, text }),
        signal: controller.signal,
      })
        .then((loaded) => {
          setPreview({ ...loaded, templateId });
          setError(null);
        })
        .catch((caught: unknown) => {
          if (controller.signal.aborted) return;
          setError(
            caught instanceof ApiError ? caught.message : 'Die Textvorschau ist nicht erreichbar.',
          );
        });
    }, DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [patientId, templateId, text]);

  if (error) return <p className="banner error span-2">{error}</p>;
  if (!preview || preview.templateId !== templateId) {
    return <p className="muted span-2">Textvorschau wird geladen …</p>;
  }
  if (!preview.markdown) return <pre className="protocol span-2">{preview.body}</pre>;
  return (
    <div className="markdown filled span-2" role="region" aria-label="Textvorschau">
      <Markdown remarkPlugins={KEEP_BREAKS} disallowedElements={['a']} unwrapDisallowed>
        {preview.body}
      </Markdown>
    </div>
  );
}
