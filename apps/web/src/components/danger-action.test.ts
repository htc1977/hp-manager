import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, it } from 'node:test';
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ConfirmProvider, openConfirmDialog } from './confirm-dialog';
import { DangerAction, DangerButton, dangerConfirmOptions } from './danger-action';

const confirm = { title: 'Benutzer löschen?', description: 'Max wird gelöscht.' } as const;

function render(props: Partial<ComponentProps<typeof DangerAction>>) {
  const action = createElement(DangerAction, {
    confirm,
    onConfirm: () => undefined,
    ...props,
  } as ComponentProps<typeof DangerAction>);
  return renderToStaticMarkup(createElement(ConfirmProvider, null, action));
}

const root = new URL('../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
const sources = readdirSync(root, { recursive: true, encoding: 'utf8' })
  .filter((path) => path.endsWith('.tsx'))
  .map((path) => ({ path, text: read(path) }));

describe('Gemeinsamer Baustein für Löschaktionen', () => {
  it('zeigt in Listen nur den Mülleimer mit Tooltip und zugänglichem Namen', () => {
    const html = render({ kind: 'delete', iconFor: 'Max Muster' });
    assert.match(html, /class="icon-action danger"/);
    assert.match(html, /aria-label="Max Muster löschen"/);
    assert.match(html, /title="Max Muster löschen"/);
    assert.match(html, /<svg[^>]*lucide-trash/);
    assert.equal(html.replace(/<[^>]+>/g, ''), '');
    assert.match(read('index.css'), /\.icon-action\.danger \{[^}]*width: var\(--control-height\);/);
    assert.match(
      read('index.css'),
      /\.icon-action\.danger \{[^}]*height: var\(--control-height\);/,
    );
  });

  it('zeigt sonst den Mülleimer vor „Löschen“ oder „Entfernen“', () => {
    assert.match(render({ kind: 'delete' }), /class="button danger-ghost"><svg.*<\/svg>Löschen</);
    assert.match(render({ kind: 'remove' }), /<svg.*<\/svg>Entfernen</);
  });

  it('behält den eigenen Text anderer Gefahrenaktionen', () => {
    const html = render({ label: 'Zahlung zurücksetzen' });
    assert.match(html, /class="button danger-ghost">Zahlung zurücksetzen</);
    assert.match(
      renderToStaticMarkup(createElement(DangerButton, { type: 'submit', label: 'Absagen' })),
      /type="submit" class="button danger-ghost">Absagen</,
    );
    assert.match(render({ label: 'Löschung vormerken', filled: true }), /class="button danger"/);
  });

  it('bestätigt immer im Gefahrenstil', () => {
    assert.deepEqual(dangerConfirmOptions('delete', confirm), {
      ...confirm,
      confirmLabel: 'Löschen',
      danger: true,
      trash: true,
    });
    assert.equal(dangerConfirmOptions('remove', confirm).confirmLabel, 'Entfernen');
    const reset = dangerConfirmOptions('other', { ...confirm, confirmLabel: 'Zurücksetzen' });
    assert.equal(reset.confirmLabel, 'Zurücksetzen');
    assert.equal(reset.danger, true);
  });

  it('setzt den ersten Fokus nach dem Öffnen auf „Abbrechen“', () => {
    const calls: string[] = [];
    const dialog = {
      open: false,
      showModal() {
        this.open = true;
        calls.push('open');
      },
    };
    const cancel = { focus: () => calls.push('focus') };
    const open = () =>
      openConfirmDialog(
        { current: dialog as unknown as HTMLDialogElement },
        { current: cancel as unknown as HTMLButtonElement },
      );
    open();
    open();
    assert.deepEqual(calls, ['open', 'focus']);
  });
});

describe('Einheitliche Verwendung', () => {
  const outside = sources.filter(
    ({ path }) => !['components/danger-action.tsx', 'components/confirm-dialog.tsx'].includes(path),
  );

  it('baut Löschauslöser nur mit dem gemeinsamen Baustein', () => {
    for (const { path, text } of outside) {
      assert.doesNotMatch(text, /danger-ghost|icon-action danger|danger: true/, path);
      assert.doesNotMatch(text, /Trash2/, path);
      // Erlaubt bleiben die Farbvorschau und der eigene Stornodialog.
      if (['administration/BrandingPage.tsx', 'invoices/InvoiceCancelDialog.tsx'].includes(path))
        continue;
      assert.doesNotMatch(text, /button danger/, path);
    }
  });

  it('nennt gespeicherte Daten „Löschen“ und Formularzeilen „Entfernen“', () => {
    const removing = outside.filter(({ text }) => text.includes('kind="remove"'));
    assert.deepEqual(removing.map(({ path }) => path).sort(), [
      'anamnesis/TemplateForm.tsx',
      'invoices/InvoiceForm.tsx',
    ]);
    for (const { path, text } of outside) {
      if (text.includes('kind="remove"')) continue;
      assert.doesNotMatch(text, /(label|Label)[=:] ?['"`{]+[^'"`]*entfernen/i, path);
      if (path === 'administration/BrandingPage.tsx') continue;
      assert.doesNotMatch(text, />\s*(Löschen|Entfernen)\s*</, path);
    }
  });

  it('lässt neutrale Aktionen unverändert', () => {
    const labels = outside.flatMap(({ text }) =>
      [...text.matchAll(/<Danger(?:Action|Button)[^>]*?label="([^"]+)"/g)].map((m) => m[1]),
    );
    assert.deepEqual(labels.sort(), [
      'Absagen',
      'Auf Standard zurücksetzen',
      'Auf Standard zurücksetzen',
      'Für alle Dokumentarten übernehmen',
      'Löschlauf starten',
      'Löschung vormerken',
      'Maße auf Standard zurücksetzen',
      'Stornieren',
      'Termin absagen',
      'Zahlung zurücksetzen',
    ]);
  });

  it('verwendet keine festen Rottöne für Fehler und Gefahren', () => {
    assert.doesNotMatch(read('index.css'), /#f8ece8|#c45b4e|color-mix\(in srgb, #8d3b32/);
    assert.doesNotMatch(read('index.css'), /(background|color): #8d3b32/);
    for (const { path, text } of sources) assert.doesNotMatch(text, /text-red-/, path);
  });
});
