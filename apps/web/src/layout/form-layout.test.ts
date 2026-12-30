import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
  selector: match[1]!.replace(/\s+/g, ' ').trim(),
  body: match[2]!.replace(/\s+/g, ' ').trim(),
}));

function body(selector: string): string {
  const found = rules.filter((rule) => rule.selector === selector);
  assert.ok(found.length > 0, `Regel ${selector} fehlt`);
  return found.map((rule) => rule.body).join(' ');
}

describe('Anordnung der Formularfelder', () => {
  it('teilt Zeilen in gleich breite Spalten', () => {
    for (const selector of ['.form-grid', '.form-grid.even', '.form-row', '.timing-fields']) {
      assert.match(body(selector), /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
    }
    assert.match(body('.form-grid.even.three'), /repeat\(3, minmax\(0, 1fr\)\)/);
    assert.doesNotMatch(css, /\.field-(short|medium|long|grow)|\.keep-row/);
  });

  it('stellt auf schmalen Displays alle Felder gleich breit untereinander', () => {
    assert.match(
      body('.form-grid.even, .form-grid.even:is(.three, .compact), .timing-fields, .form-row'),
      /grid-template-columns: minmax\(0, 1fr\);/,
    );
  });

  it('hält 12 px zwischen den Zeilen', () => {
    assert.match(css, /--space-3: 12px;/);
    assert.match(body('.form-grid.even'), /gap: var\(--space-3\) var\(--space-4\);/);
  });
});

describe('Seitenaufbau', () => {
  it('hält 20 px unter jedem Seitenkopf', () => {
    assert.match(css, /--space-5: 20px;/);
    assert.match(css, /--section-gap: var\(--space-5\);/);
    assert.match(body('.page-head'), /margin-bottom: var\(--section-gap\);/);
    assert.doesNotMatch(body('.calendar-page > .page-head'), /margin-bottom/);
  });

  it('zeichnet Auswahlgruppen wie Tabs aus', () => {
    assert.match(
      body(
        ".patient-tabs button[aria-selected='true'], .choice-group button:is([aria-pressed='true'], [aria-selected='true'])",
      ),
      /border-bottom-color: var\(--color-accent-text\);/,
    );
    assert.doesNotMatch(css, /\.segmented|\.choice-row/);
  });
});
