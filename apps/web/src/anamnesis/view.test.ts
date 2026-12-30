import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { AnamnesisField, AnamnesisLink } from '@hp/shared';
import { anamnesisAuditLines } from './format';
import {
  answerText,
  fieldSummary,
  fillBadge,
  incompleteFields,
  isWideAnswer,
  labelError,
  linkText,
  optionsError,
  type DraftField,
} from './view';

const field = (patch: Partial<AnamnesisField> = {}): AnamnesisField => ({
  key: 'f1',
  label: 'Beschwerden',
  type: 'text',
  required: false,
  options: [],
  ...patch,
});

const draft = (patch: Partial<DraftField> = {}): DraftField => ({
  key: 'f1',
  label: 'Beschwerden',
  type: 'text',
  required: false,
  optionsText: '',
  ...patch,
});

const link = (patch: Partial<AnamnesisLink>): AnamnesisLink => ({
  state: 'valid',
  at: '2027-01-06T10:00:00.000Z',
  recipient: 'nora@praxis.test',
  resendable: true,
  ...patch,
});

describe('Anamnese-Detail', () => {
  it('gibt nur langen oder mehrzeiligen Antworten die volle Breite', () => {
    assert.equal(isWideAnswer(answerText(field(), {})), false);
    assert.equal(isWideAnswer('Kopfschmerzen'), false);
    assert.equal(isWideAnswer('a'.repeat(81)), true);
    assert.equal(
      isWideAnswer(answerText(field({ type: 'multiselect' }), { f1: ['a', 'b'] })),
      true,
    );
    assert.equal(answerText(field({ type: 'date' }), { f1: '2026-12-30' }), '30.12.2026');
  });

  it('kennzeichnet den Status', () => {
    assert.deepEqual(fillBadge('open'), { label: 'Offen', className: 'pill warn' });
    assert.equal(fillBadge('completed').label, 'Beendet');
    assert.equal(fillBadge('practice').label, 'In der Praxis ausgefüllt');
  });

  it('nennt den Stand des Links', () => {
    assert.match(linkText(link({})), /^Gültig bis 06\.01\.2027/);
    assert.match(linkText(link({ state: 'used' })), /^Eingelöst am /);
    assert.match(linkText(link({ state: 'expired' })), /^Abgelaufen am /);
    assert.equal(linkText(link({ state: 'none', at: null })), 'Kein Link vorhanden');
  });

  it('zeigt das erneute Senden im Änderungsverlauf', () => {
    const [line] = anamnesisAuditLines({
      id: 1,
      actor: 'Verwaltung',
      at: '2026-12-30T10:00:00.000Z',
      before: null,
      after: { linkRecipient: 'nora@praxis.test', linkExpiresAt: '2027-01-06T10:00:00.000Z' },
    });
    assert.match(line ?? '', /^Link erneut an nora@praxis\.test gesendet, gültig bis 06\.01\.2027/);
  });
});

describe('Anamnese-Editor', () => {
  it('fasst ein eingeklapptes Feld zusammen', () => {
    assert.equal(fieldSummary(draft()), 'Text');
    assert.equal(
      fieldSummary(draft({ type: 'select', required: true, optionsText: 'gut\n\nschlecht' })),
      'Auswahl · 2 Möglichkeiten · Pflichtfeld',
    );
  });

  it('findet Felder, die beim Speichern aufklappen müssen', () => {
    const fields = [
      draft(),
      draft({ key: 'f2', label: ' ' }),
      draft({ key: 'f3', label: 'beschwerden' }),
      draft({ key: 'f4', label: 'Schlaf', type: 'select' }),
      draft({ key: 'f5', label: 'Appetit', type: 'multiselect', optionsText: 'gut' }),
      draft({ key: 'f6', label: 'Sport', type: 'select', optionsText: 'ja\nnein' }),
    ];
    assert.deepEqual(incompleteFields(fields), ['f2', 'f3', 'f4', 'f5']);
    assert.equal(labelError(fields, 0), undefined);
    assert.match(optionsError(draft({ type: 'select', optionsText: 'ja\nJA' })) ?? '', /doppelt/);
  });
});
