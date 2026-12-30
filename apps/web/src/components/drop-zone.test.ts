import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DropZone } from './drop-zone';

const render = (props: Partial<ComponentProps<typeof DropZone>> = {}) =>
  renderToStaticMarkup(
    createElement(DropZone, { label: 'Praxis-Logo', hint: 'SVG', accept: '.svg', ...props }),
  );

describe('Ablagefläche', () => {
  it('zeigt als Zeile Vorschau, Hinweis, Auswahl und weitere Aktionen', () => {
    const html = render({
      row: {
        preview: createElement('img', { alt: 'Vorschau' }),
        action: 'Ersetzen',
        extra: createElement('button', { type: 'button' }, 'Weg'),
      },
    });
    assert.match(html, /class="drop-zone row" role="group"/);
    assert.match(html, /Vorschau.*Praxis-Logo.*SVG.*>Ersetzen<.*>Weg</);
    assert.match(html, /type="file" accept=".svg"/);
  });

  it('behält die bisherige Form', () => {
    assert.match(render(), /class="drop-zone".*>Datei auswählen</);
    assert.match(
      render({ compact: true, multiple: true }),
      /drop-zone compact.*>Dateien auswählen</,
    );
  });
});
