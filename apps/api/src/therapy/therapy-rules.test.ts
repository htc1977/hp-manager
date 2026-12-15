import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { therapyDraft, therapyExcerpt, therapyFieldError } from './therapy-rules';

const today = '2026-12-15';

describe('Therapieplan', () => {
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
    assert.equal(therapyExcerpt(draft.content), 'Ziel Ruhe');
  });
});
