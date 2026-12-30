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
  it('lässt Felder in Spalten nur so hoch wie ihren Inhalt', () => {
    assert.match(body('.field-grow'), /flex: none;/);
    assert.match(body('.form-grid.sized.form-rows'), /flex-direction: column;/);
  });

  it('gibt `.field-grow` eine Breitenbasis nur in Zeilen', () => {
    const growing = rules.filter(
      (rule) => rule.selector.endsWith('.field-grow') && /flex: 1 /.test(rule.body),
    );
    assert.deepEqual(
      growing.map((rule) => rule.selector),
      [':where(.form-grid.sized:not(.form-rows), .form-row, .timing-fields) > .field-grow'],
    );
    assert.match(growing[0]!.body, /flex: 1 1 var\(--field-medium\);/);
    assert.match(body('.form-row.keep-row > .field-grow'), /flex-basis: 0;/);
  });

  it('nimmt die Breitenbasis zurück, sobald Zeilen auf schmalen Displays untereinander stehen', () => {
    assert.match(
      body(':is(.form-grid.sized, .timing-fields, .form-row:not(.keep-row)) > .field-grow'),
      /flex: none;/,
    );
  });

  it('lässt Dokumentkarten untereinander nur so hoch wie ihren Inhalt', () => {
    assert.doesNotMatch(
      body('.document-card .document-meta').split('gap: var(--space-2);')[0]!,
      /flex/,
    );
    assert.match(
      css,
      /@media \(min-width: 720px\) \{\s*\.document-card \.document-meta \{\s*flex: 1 1 12rem;/,
    );
  });

  it('hält 12 px zwischen den Zeilen', () => {
    assert.match(css, /--space-3: 12px;/);
    assert.match(body('.form-grid.sized'), /gap: var\(--space-3\) var\(--space-4\);/);
  });
});
