import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  extraTextError,
  fillTemplate,
  generatedFileName,
  templateBodyError,
  templateKindError,
  templateNameError,
} from './document-template-rules';

const input = {
  patient: {
    name: 'Mira Holz',
    salutation: 'Frau',
    street: 'Lindenweg',
    houseNumber: '4',
    postalCode: '10115',
    city: 'Berlin',
    email: 'mira@praxis.test',
    phone: '',
    birthDate: '1984-03-12',
  },
  practice: {
    name: 'Lindenpraxis',
    street: 'Waldweg 1',
    postalCode: '70173',
    city: 'Stuttgart',
  },
  today: '2026-12-15',
  text: 'Fencheltee',
};

describe('Dokumentvorlagen', () => {
  it('ersetzt Platzhalter und hängt den Zusatztext an', () => {
    const filled = fillTemplate(
      'Guten Tag {{patient.anrede}} {{patient.name}},\n{{patient.adresse}}\ngeboren {{patient.geburtsdatum}}\n{{praxis.name}}, {{praxis.adresse}}\n{{datum}}\n{{unbekannt}}',
      input,
    );
    assert.match(filled, /Guten Tag Frau Mira Holz/);
    assert.match(filled, /Lindenweg 4, 10115 Berlin/);
    assert.match(filled, /geboren 12\.03\.1984/);
    assert.match(filled, /Lindenpraxis, Waldweg 1, 70173 Stuttgart/);
    assert.match(filled, /15\.12\.2026/);
    assert.match(filled, /\{\{unbekannt\}\}/);
    assert.match(filled, /\n\nFencheltee$/);
    assert.equal(filled.includes('{{patient.telefon}}'), false);
  });

  it('löst alte englische Platzhalter weiter auf', () => {
    const filled = fillTemplate(
      'Guten Tag {{ patient.salutation }} {{patient.name}}, {{practice.name}} {{date}}',
      input,
    );
    assert.match(filled, /Guten Tag Frau Mira Holz/);
    assert.match(filled, /Lindenpraxis/);
    assert.match(filled, /15\.12\.2026/);
  });

  it('setzt den Zusatztext an die Stelle von {{text}}', () => {
    const filled = fillTemplate('Bitte {{ text }} einnehmen.', input);
    assert.equal(filled, 'Bitte Fencheltee einnehmen.');
  });

  it('lässt ein leeres Telefon leer', () => {
    const filled = fillTemplate('Tel {{patient.telefon}}.', { ...input, text: '' });
    assert.equal(filled, 'Tel .');
  });

  it('prüft Name, Text und Art', () => {
    assert.equal(templateNameError('  '), 'Der Name fehlt.');
    assert.equal(templateNameError('a'.repeat(201)), 'Der Name ist zu lang.');
    assert.equal(templateNameError('Befund'), null);
    assert.equal(templateBodyError(' \n '), 'Der Text fehlt.');
    assert.equal(templateBodyError('a'.repeat(20_001)), 'Der Text ist zu lang.');
    assert.equal(templateKindError('brief'), 'Die Art ist ungültig.');
    assert.equal(templateKindError('letter'), null);
    assert.equal(extraTextError('  ', true), 'Der Text fehlt.');
    assert.equal(extraTextError('', false), null);
  });

  it('bildet einen Dateinamen aus dem Titel', () => {
    assert.equal(generatedFileName('Ärztlicher Brief'), 'Arztlicher-Brief.pdf');
    assert.equal(generatedFileName('***'), 'dokument.pdf');
  });
});
