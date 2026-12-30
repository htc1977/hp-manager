import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DOCUMENT_TEMPLATE_PLACEHOLDERS } from '@hp/shared';
import { markdownToPlainText, parseMarkdown } from '../markdown/markdown';
import {
  editableTemplateBody,
  fillDocument,
  hasVisibleText,
  templateBodyToStore,
} from './document-markdown';
import { fillTemplate, type TemplateFillInput } from './document-template-rules';

const input: TemplateFillInput = {
  patient: {
    name: 'Mira Holz',
    salutation: 'Frau',
    street: 'Lindenweg',
    houseNumber: '4',
    postalCode: '10115',
    city: 'Berlin',
    email: 'mira_holz@praxis.test',
    phone: '+49 30 123',
    birthDate: '1984-03-12',
  },
  practice: { name: 'Lindenpraxis', street: 'Waldweg 1', postalCode: '70173', city: 'Stuttgart' },
  today: '2026-12-30',
  text: '',
};

const named = (name: string): TemplateFillInput => ({
  ...input,
  patient: { ...input.patient, name },
});
const fill = (body: string, values: TemplateFillInput = input) => {
  const result = fillDocument({ body, bodyMarkdown: true }, values);
  assert.equal(result.markdown, true);
  return result.body;
};
const withExtra = (body: string, text: string) => fill(body, { ...input, text });
const plain = (text: string) => ({ text, bold: false, italic: false });
const bold = (text: string) => ({ text, bold: true, italic: false });

describe('Platzhalter in formatierten Vorlagen', () => {
  it('ersetzt alle bekannten Platzhalter wie bisher', () => {
    const body = [
      ...DOCUMENT_TEMPLATE_PLACEHOLDERS.filter((item) => item !== '{{text}}'),
      '{{ patient.name }}',
      '{{practice.name}}',
      '{{unbekannt}}',
    ].join('\n');
    assert.equal(markdownToPlainText(fill(body)), fillTemplate(body, input));
    assert.equal(fill('{{constructor}}'), '{{constructor}}');
  });

  it('übernimmt die Formatierung um den Platzhalter', () => {
    const blocks = parseMarkdown(
      fill('# {{patient.name}}\n\n**{{patient.name}}** und *{{datum}}*\n\n- {{praxis.name}}'),
    );
    assert.equal(blocks[0]?.heading, 1);
    assert.deepEqual(blocks[1]?.runs, [
      bold('Mira Holz'),
      plain(' und '),
      { text: '30.12.2026', bold: false, italic: true },
    ]);
    assert.equal(blocks[2]?.marker, '•');
  });

  it('lässt leere Werte ohne Markdown-Reste weg', () => {
    const empty = { ...input, patient: { ...input.patient, phone: '' } };
    assert.equal(fill('A\n\n{{patient.telefon}}\n\n**{{patient.telefon}}**\n\nB', empty), 'A\n\nB');
    assert.equal(fill('**{{patient.telefon}} {{patient.name}}**', empty), '**Mira Holz**');
  });
});

describe('Maskierung eingesetzter Werte', () => {
  const values = [
    '*Mira*',
    '**Mira**',
    '_Mira_',
    '# Mira',
    '- Mira',
    '+ Mira',
    '1. Mira',
    '2) Mira',
    '> Mira',
    '---',
    '===',
    '[Mira](https://example.org)',
    '<https://example.org>',
    '![Bild](a.png)',
    '`Mira`',
    '<b>Mira</b>',
    '&amp; &#42;',
    'Mira\\',
    '(Mira)',
    'Mira.',
    '[a]: /ziel',
    '{{datum}}',
    '$& $1',
  ];

  it('erzeugt keine Formatierung', () => {
    for (const value of values) {
      const blocks = parseMarkdown(fill('{{patient.name}}', named(value)));
      assert.equal(blocks.length, 1, value);
      assert.deepEqual(
        blocks[0],
        { runs: [plain(value)], heading: 0, depth: 0, marker: null, gap: 'none' },
        value,
      );
      assert.deepEqual(parseMarkdown(fill('a\n{{patient.name}}\nb', named(value)))[0]?.runs, [
        plain(`a\n${value}\nb`),
      ]);
    }
  });

  it('behält die Formatierung der Vorlage', () => {
    for (const value of values) {
      for (const [before, after] of [
        ['', ''],
        ['x', 'y'],
      ] as const) {
        const source = before ? '&#120;**{{patient.name}}**&#121;' : '**{{patient.name}}**';
        const runs = parseMarkdown(fill(source, named(value)))[0]?.runs;
        assert.deepEqual(
          runs,
          [...(before ? [plain(before)] : []), bold(value), ...(after ? [plain(after)] : [])],
          value,
        );
      }
      const link = parseMarkdown(fill('[{{patient.name}}](https://example.org)', named(value)));
      assert.deepEqual(link[0]?.runs, [plain(value)], value);
      const heading = parseMarkdown(fill('## {{patient.name}}', named(value)));
      assert.equal(heading[0]?.heading, 2);
      assert.deepEqual(heading[0]?.runs, [bold(value)], value);
    }
  });
});

describe('Formatierter Zusatztext', () => {
  it('ersetzt {{text}} mit eigenen Blöcken', () => {
    assert.equal(
      withExtra('Vor\n\n{{text}}\n\nNach', '# Kopf\n\n- a\n- b'),
      'Vor\n\n# Kopf\n\n- a\n- b\n\nNach',
    );
    assert.equal(withExtra('Vor:\n{{text}}\nNach', '- a'), 'Vor:\n\n- a\n\nNach');
    assert.equal(withExtra('Vor {{text}} nach', '- a'), 'Vor\n\n- a\n\nnach');
  });

  it('fließt in derselben Zeile ein', () => {
    assert.equal(withExtra('Bitte {{ text }} einnehmen.', '**Tee**'), 'Bitte **Tee** einnehmen.');
    assert.equal(withExtra('Vor:\n{{text}}\nNach', '**Mitte**'), 'Vor:\n**Mitte**\nNach');
    assert.equal(withExtra('**{{text}}**', '**Tee** warm'), '**Tee warm**');
    assert.equal(withExtra('# {{text}}', 'a\n\nb'), '# a b');
    assert.equal(withExtra('- {{text}}', '# Kopf'), '- **Kopf**');
  });

  it('hängt den Text ohne Platzhalter an und ersetzt darin nichts', () => {
    assert.equal(withExtra('Vorlage', '1. eins\n2. {{datum}}'), 'Vorlage\n\n1. eins\n2. {{datum}}');
    assert.equal(withExtra('Vorlage\n\n{{text}}', ''), 'Vorlage');
  });

  it('erkennt Text ohne sichtbaren Inhalt', () => {
    assert.equal(hasVisibleText('---'), false);
    assert.equal(hasVisibleText('**a**'), true);
  });
});

describe('Bestehende Vorlagen in reinem Text', () => {
  const legacy = {
    body: '# Kein Titel\n*Mira* {{patient.name}}\n\n\n- Strich\n  eingerückt\n1. Mai\n______',
    bodyMarkdown: false,
  };

  it('zeigt Zeichen im Editor als Zeichen', () => {
    const blocks = parseMarkdown(editableTemplateBody(legacy));
    assert.deepEqual(
      blocks.map((block) => [block.heading, block.marker, block.runs]),
      [
        [0, null, [plain('# Kein Titel\n*Mira* {{patient.name}}')]],
        [0, null, [plain('- Strich\neingerückt\n1. Mai\n______')]],
      ],
    );
    assert.match(editableTemplateBody(legacy), /\{\{patient\.name\}\}/);
  });

  it('bleibt ohne Änderung reiner Text und ergibt dasselbe wie bisher', () => {
    const stored = templateBodyToStore(legacy, editableTemplateBody(legacy));
    assert.deepEqual(stored, legacy);
    assert.deepEqual(fillDocument(stored, input), {
      body: fillTemplate(legacy.body, input),
      markdown: false,
    });
  });

  it('wird mit einer Änderung zu Markdown', () => {
    const changed = `${editableTemplateBody(legacy)} **neu**`;
    assert.deepEqual(templateBodyToStore(legacy, changed), { body: changed, bodyMarkdown: true });
    assert.deepEqual(templateBodyToStore(null, ' neu '), { body: 'neu', bodyMarkdown: true });
  });

  it('maskiert den Vorlagentext neben formatiertem Zusatztext', () => {
    const result = fillDocument(legacy, { ...input, text: '**neu**' });
    assert.equal(result.markdown, true);
    const blocks = parseMarkdown(result.body);
    assert.deepEqual(blocks[0]?.runs, [plain('# Kein Titel\n*Mira* Mira Holz')]);
    assert.deepEqual(blocks[2]?.runs, [bold('neu')]);
  });
});
