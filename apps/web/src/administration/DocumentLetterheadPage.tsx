import { Type } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  LETTERHEAD_BYTE_LIMIT,
  type DocumentLetterheadView,
  type InvoiceLayoutView,
  type LetterheadPageChoice,
} from '@hp/shared';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { useConfirm } from '../components/confirm-dialog';
import { useConfirmLeave } from '../components/unsaved-changes';
import { DocumentLayoutEditor } from './DocumentLayoutEditor';
import { InvoiceLayoutEditor } from './InvoiceLayoutPage';
import {
  KIND_TABS,
  copyAllDescription,
  parseKindTab,
  type KindTab,
  type Sheet,
} from './letterhead-form';
import { PdfPagesDialog, type SheetActions } from './LetterheadParts';
import { inspectLetterhead, type PdfInspection } from './pdf-image';

const messageOf = (caught: unknown, fallback: string) =>
  caught instanceof ApiError ? caught.message : fallback;

export function DocumentLetterheadPage() {
  const [params] = useSearchParams();
  const confirmLeave = useConfirmLeave();
  const confirm = useConfirm();
  const [view, setView] = useState<DocumentLetterheadView | null>(null);
  const [invoice, setInvoice] = useState<InvoiceLayoutView | null>(null);
  const [kind, setKind] = useState<KindTab>(() => parseKindTab(params.get('art')));
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Sheet>('first');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{
    file: File;
    sheet: Sheet;
    inspection: PdfInspection;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      api<DocumentLetterheadView>('/api/admin/document-letterheads', { signal: controller.signal }),
      api<InvoiceLayoutView>('/api/admin/invoice-layout', { signal: controller.signal }),
    ])
      .then(([documents, layout]) => {
        setView(documents);
        setInvoice(layout);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(messageOf(caught, 'Das Briefpapier ist nicht erreichbar.'));
      });
    return () => controller.abort();
  }, []);

  const current = view?.kinds.find((entry) => entry.kind === kind) ?? null;
  const stored = kind === 'invoice' ? invoice : current;

  async function chooseKind(next: KindTab) {
    if (next === kind || busy || !(await confirmLeave())) return;
    setError(null);
    setKind(next);
  }

  async function run(action: () => Promise<void>, success: string, failure: string) {
    setError(null);
    setBusy(true);
    try {
      await action();
      toast.success(success);
    } catch (caught) {
      setError(messageOf(caught, failure));
    } finally {
      setBusy(false);
    }
  }

  async function sendSheet(slot: Sheet, init: RequestInit) {
    if (kind === 'invoice') {
      setInvoice(
        await api<InvoiceLayoutView>(`/api/admin/invoice-layout/letterhead/${slot}`, init),
      );
    } else {
      setView(
        await api<DocumentLetterheadView>(`/api/admin/document-letterheads/${kind}/${slot}`, init),
      );
    }
  }

  function upload(slot: Sheet, file: File, choice?: LetterheadPageChoice) {
    const body = new FormData();
    if (choice) body.set('pages', choice);
    body.set('file', file);
    return run(
      () => sendSheet(slot, { method: 'POST', body }),
      'Briefpapier gespeichert.',
      'Das Briefpapier konnte nicht gespeichert werden.',
    );
  }

  async function chooseFile(file: File) {
    setError(null);
    if (file.size > LETTERHEAD_BYTE_LIMIT) {
      setError('Die Datei ist größer als 8 MB.');
      return;
    }
    setBusy(true);
    const inspection = await inspectLetterhead(file);
    setBusy(false);
    if (inspection) setPending({ file, sheet, inspection });
    else await upload(sheet, file);
  }

  function settle(choice: LetterheadPageChoice | null) {
    if (!pending) return;
    pending.inspection.thumbs.forEach((thumb) => URL.revokeObjectURL(thumb));
    setPending(null);
    if (choice) void upload(pending.sheet, pending.file, choice);
  }

  async function copyAll() {
    if (!stored) return;
    const accepted = await confirm({
      title: 'Für alle Dokumentarten übernehmen?',
      description: copyAllDescription(kind, stored),
      confirmLabel: 'Übernehmen',
    });
    if (!accepted) return;
    await run(
      async () => {
        setView(
          await api<DocumentLetterheadView>(`/api/admin/document-letterheads/${kind}/copy`, {
            method: 'POST',
          }),
        );
        if (kind !== 'invoice')
          setInvoice(await api<InvoiceLayoutView>('/api/admin/invoice-layout'));
      },
      'Briefpapier übernommen.',
      'Das Briefpapier konnte nicht übernommen werden.',
    );
  }

  const actions: SheetActions | null = stored && {
    stored,
    sheet,
    busy,
    onSheet: setSheet,
    onFile: (file) => void chooseFile(file),
    onRemove: () =>
      void run(
        () => sendSheet(sheet, { method: 'DELETE' }),
        'Briefpapier entfernt.',
        'Das Briefpapier konnte nicht entfernt werden.',
      ),
    onCopyAll: () => void copyAll(),
  };

  return (
    <section className="page">
      <header className="page-head">
        <h1>Briefpapier</h1>
      </header>
      {error ? (
        <p className="banner error" role="alert">
          {error}
        </p>
      ) : null}
      {!view && !error ? <p className="muted">Briefpapier wird geladen …</p> : null}
      {view && invoice && actions ? (
        <div className="stack">
          <div className="toolbar">
            <div className="segmented" role="group" aria-label="Dokumentart">
              {KIND_TABS.map((entry) => (
                <button
                  key={entry.key}
                  type="button"
                  aria-pressed={kind === entry.key}
                  className={kind === entry.key ? 'is-selected' : undefined}
                  onClick={() => void chooseKind(entry.key)}
                >
                  {entry.label}
                </button>
              ))}
            </div>
            <Link
              className="button ghost push-end"
              to={`/administration/briefpapier/schriften?art=${kind}`}
            >
              <Type aria-hidden className="size-4" />
              Schriften
            </Link>
          </div>
          {kind === 'invoice' ? (
            <InvoiceLayoutEditor view={invoice} actions={actions} onSaved={setInvoice} />
          ) : current ? (
            <DocumentLayoutEditor
              key={current.kind}
              current={current}
              kinds={view.kinds}
              invoice={invoice}
              actions={actions}
              onSaved={setView}
            />
          ) : null}
        </div>
      ) : null}
      {pending && stored ? (
        <PdfPagesDialog
          inspection={pending.inspection}
          sheet={pending.sheet}
          stored={stored}
          onChoose={settle}
          onCancel={() => settle(null)}
        />
      ) : null}
    </section>
  );
}
