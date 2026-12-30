import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { therapyDraft, therapyExcerpt, therapyFieldError } from './therapy-rules';

const today = '2026-12-15';

describe('Therapieplan', () => {
  it('wandelt die Ausgabe des Editors in reinen Text', () => {
    // Ausgabe des Editors.
    const cases: [string, string][] = [
      [String.raw`\*Stern\* und \_Unterstrich\_`, '*Stern* und _Unterstrich_'],
      [String.raw`\# Titel`, '# Titel'],
      [String.raw`\- liste`, '- liste'],
      [String.raw`1\. liste`, '1. liste'],
      [String.raw`\> zitat`, '> zitat'],
      [String.raw`\---`, '---'],
      [String.raw`2 \* 3 = 6 & a < b`, '2 * 3 = 6 & a < b'],
      [String.raw`Wert \[offen] \<b>`, 'Wert [offen] <b>'],
      [String.raw`C:\Pfad und \\\*`, String.raw`C:\Pfad und \*`],
      [String.raw`\~~weg~~ \[x]\(javascript:alert(1))`, '~~weg~~ [x](javascript:alert(1))'],
      [
        String.raw`\*\*fett\*\* *kursiv* \[L]\(https://example.org)`,
        '**fett** kursiv [L](https://example.org)',
      ],
      [String.raw`\`code\` [Link](https://example.org)`, '`code` Link'],
      ['Wor&#x74;**(fett)**&#x65;nde', 'Wort(fett)ende'],
      ['Mehr **eins**', 'Mehr eins'],
      ['**zwei _drei_**', 'zwei drei'],
      ['**zwei**_drei_', 'zweidrei'],
      ['Siehe <https://example.org/a?b=1&c=2>', 'Siehe https://example.org/a?b=1&c=2'],
      [String.raw`x\![L](https://a.de/x_\(y\))`, 'x!L'],
      ['[L](<https://a.de/a b>)', 'L'],
    ];
    for (const [markdown, plain] of cases) assert.equal(therapyExcerpt(markdown), plain, markdown);
    assert.equal(
      therapyExcerpt('# Befund\n\nErste Zeile\nzweite **fett**\n\n- Punkt\n  weiter'),
      'Befund\nErste Zeile\nzweite fett\n· Punkt\nweiter',
    );
    assert.equal(therapyExcerpt('Start\n1\\. Mai\n\\# kein Titel'), 'Start\n1. Mai\n# kein Titel');
    assert.equal(therapyExcerpt('**eins\nzwei**'), 'eins\nzwei');
  });

  it('verlangt Titel, Datum und Inhalt', () => {
    assert.equal(
      therapyFieldError({ title: '  ', date: '2026-06-01', content: 'Plan' }, today),
      'Der Titel fehlt.',
    );
    assert.equal(
      therapyFieldError({ title: 'Plan', date: '2026-12-16', content: 'Plan' }, today),
      'Das Datum liegt in der Zukunft.',
    );
    assert.equal(
      therapyFieldError({ title: 'Plan', date: '2026-06-01', content: '  ' }, today),
      'Der Inhalt fehlt.',
    );
    assert.equal(
      therapyFieldError({ title: ' Plan ', date: '2026-06-01', content: '## Ziel\n\nRuhe' }, today),
      null,
    );
    const draft = therapyDraft({ title: ' Plan ', date: '2026-06-01', content: '## Ziel\n\nRuhe' });
    assert.equal(draft.title, 'Plan');
    assert.equal(therapyExcerpt(draft.content), 'Ziel\nRuhe');
  });
});
