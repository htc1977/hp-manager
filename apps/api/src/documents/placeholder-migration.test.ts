import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { rewriteTemplatePlaceholders } from '@hp/shared';

describe('Platzhalter-Migration', () => {
  it('schreibt englische Platzhalter auf die deutschen Namen um', () => {
    const rewritten = rewriteTemplatePlaceholders(
      'Guten Tag {{ patient.salutation }} {{patient.name}}, {{practice.name}} {{ date }} {{patient.address}} {{patient.birthDate}} {{patient.phone}} {{practice.address}}',
    );
    assert.equal(
      rewritten,
      'Guten Tag {{patient.anrede}} {{patient.name}}, {{praxis.name}} {{datum}} {{patient.adresse}} {{patient.geburtsdatum}} {{patient.telefon}} {{praxis.adresse}}',
    );
  });

  it('lässt deutsche und unbekannte Platzhalter stehen', () => {
    assert.equal(
      rewriteTemplatePlaceholders('{{patient.anrede}} {{unbekannt}} {{text}}'),
      '{{patient.anrede}} {{unbekannt}} {{text}}',
    );
  });
});
