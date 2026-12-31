import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { AnamnesisField } from '@hp/shared';
import { compareAnamnesisAnswers } from '@hp/shared';
import {
  anamnesisDraft,
  anamnesisExcerpt,
  answersError,
  completedAnswersError,
  emptyAnswers,
  templateDraft,
  templateError,
  workingAnswers,
  workingAnswersError,
} from './anamnesis-rules';

const today = '2026-12-15';

const fields: AnamnesisField[] = [
  { key: 'f1', label: 'Beschwerden', type: 'text', required: true, options: [] },
  { key: 'f2', label: 'Schlaf', type: 'select', required: false, options: ['gut', 'schlecht'] },
  { key: 'f3', label: 'Seit', type: 'date', required: false, options: [] },
  {
    key: 'f4',
    label: 'Bereiche',
    type: 'multiselect',
    required: true,
    options: ['Kopf', 'Rücken'],
  },
];

describe('Anamnese-Vorlage', () => {
  it('nimmt alle Feldtypen an und verwirft Möglichkeiten bei Text und Datum', () => {
    const input = [
      { label: 'Beschwerden', type: 'text', required: true, options: ['bleibt nicht'] },
      { label: 'Schlaf', type: 'select', required: false, options: ['gut', ' schlecht '] },
      { key: 'f9', label: 'Seit', type: 'date', required: false },
      { label: 'Bereiche', type: 'multiselect', required: true, options: ['Rücken', 'Kopf'] },
    ];
    assert.equal(templateError('Erstgespräch', input), null);
    const draft = templateDraft('Erstgespräch', input);
    assert.deepEqual(
      draft.fields.map((field) => field.type),
      ['text', 'select', 'date', 'multiselect'],
    );
    assert.deepEqual(draft.fields[0]?.options, []);
    assert.deepEqual(draft.fields[1]?.options, ['gut', 'schlecht']);
    assert.equal(draft.fields[0]?.key, 'f1');
    assert.equal(draft.fields[1]?.key, 'f2');
    assert.equal(draft.fields[2]?.key, 'f9');
    assert.equal(draft.fields[3]?.key, 'f3');
  });

  it('lehnt leere Vorlagen, doppelte Beschriftungen und zu wenige Möglichkeiten ab', () => {
    assert.equal(templateError('  ', []), 'Der Name fehlt.');
    assert.equal(templateError('Bogen', []), 'Die Vorlage braucht mindestens ein Feld.');
    assert.equal(
      templateError('Bogen', [
        { label: 'Schlaf', type: 'select', required: false, options: ['nur eine'] },
      ]),
      'Die Auswahl braucht mindestens zwei Möglichkeiten.',
    );
    assert.equal(
      templateError('Bogen', [
        { label: 'Schlaf', type: 'text', required: false, options: [] },
        { label: ' schlaf ', type: 'text', required: false, options: [] },
      ]),
      'Die Beschriftung „schlaf“ ist doppelt.',
    );
  });
});

describe('Anamnese-Antworten', () => {
  it('prüft Pflicht, Auswahl und sortiert Mehrfachauswahl nach der Vorlage', () => {
    assert.equal(
      answersError(fields, '2026-06-01', { f2: 'gut', f4: ['Kopf'] }, today),
      '„Beschwerden“ fehlt.',
    );
    assert.equal(
      answersError(fields, '2026-12-16', { f1: 'Schmerz', f4: ['Kopf'] }, today),
      'Das Datum liegt in der Zukunft.',
    );
    assert.equal(
      answersError(fields, '2026-06-01', { f1: 'Schmerz', f2: 'mittel', f4: ['Kopf'] }, today),
      '„Schlaf“ enthält eine unbekannte Auswahl.',
    );
    const answers = { f1: ' Schmerz ', f2: '', f3: '', f4: ['Rücken', 'Kopf'] };
    assert.equal(answersError(fields, '2026-06-01', answers, today), null);
    const draft = anamnesisDraft('2026-06-01', fields, answers);
    assert.equal(draft.answers.f1, 'Schmerz');
    assert.deepEqual(draft.answers.f4, ['Kopf', 'Rücken']);
    assert.equal(anamnesisExcerpt(fields, draft.answers), 'Schmerz');
  });

  it('erlaubt leere Pflichtfelder im Arbeitsstand und vergleicht Versionen', () => {
    assert.equal(workingAnswersError(fields, {}), null);
    assert.equal(completedAnswersError(fields, {}), '„Beschwerden“ fehlt.');
    assert.equal(answersError(fields, '2026-06-01', {}, today), '„Beschwerden“ fehlt.');
    const blank = emptyAnswers(fields);
    assert.equal(blank.f1, '');
    assert.deepEqual(blank.f4, []);
    assert.equal(
      workingAnswersError(fields, { f2: 'mittel' }),
      '„Schlaf“ enthält eine unbekannte Auswahl.',
    );
    const next = workingAnswers(fields, { f1: 'Druck', f4: ['Rücken'] });
    const changes = compareAnamnesisAnswers(fields, blank, next);
    assert.equal(changes.find((change) => change.key === 'f1')?.changed, true);
    assert.equal(changes.find((change) => change.key === 'f2')?.changed, false);
    assert.equal(changes.find((change) => change.key === 'f4')?.after, 'Rücken');
  });
});
