import {
  MAIL_PLACEHOLDER_PATTERN,
  mailTemplateDefinition,
  mailTemplateError,
  normalizeMailTemplate,
  sameMailTemplate,
  type MailPlaceholder,
  type MailTemplateKind,
  type MailTemplateWrite,
} from '@hp/shared';
import { escapeHtml, mailButton, mailCode, mailFacts, type MailPractice } from './mail-layout';

export type MailContent = { subject: string; text: string; html: string };

/** Angaben, aus denen eine eigene Vorlage die Mail aufbaut. */
export type MailTemplateContext = {
  kind: MailTemplateKind;
  values?: Partial<Record<MailPlaceholder, string>>;
  facts?: Array<[string, string]>;
  action?: { url: string; label: string };
  code?: { value: string; validity: string };
  /** Debug-Kennzeichnung. Sie bleibt unverändert. */
  debugNote?: string | null;
};

/** Standardmail samt Angaben für eine eigene Vorlage. */
export type TemplatedMail = MailContent & { template: MailTemplateContext };

export function withTemplate(content: MailContent, template: MailTemplateContext): TemplatedMail {
  return { ...content, template };
}

/** Baut eine eigene Vorlage. Wirft, wenn sie ungültig ist. */
export function renderMailTemplate(
  context: MailTemplateContext,
  input: MailTemplateWrite,
  practice: MailPractice,
): MailContent {
  const definition = mailTemplateDefinition(context.kind);
  if (!definition) throw new Error(`Unbekannte Mail-Art ${context.kind}`);
  const error = mailTemplateError(definition, input);
  if (error) throw new Error(error);
  const template = normalizeMailTemplate(input);
  const values: Partial<Record<string, string>> = {
    ...context.values,
    'praxis.name': practice.name.trim(),
    'praxis.adresse': [
      practice.street.trim(),
      [practice.postalCode.trim(), practice.city.trim()].filter(Boolean).join(' '),
    ]
      .filter(Boolean)
      .join(', '),
  };
  const valueOf = (key: string): string => {
    const value = values[key.trim()];
    if (typeof value !== 'string') throw new Error(`Kein Wert für {{${key.trim()}}}`);
    return value;
  };
  const fill = (text: string) =>
    text.replace(MAIL_PLACEHOLDER_PATTERN, (_, key: string) => valueOf(key));

  const subject = fill(template.subject).replace(/\s+/g, ' ').trim();
  if (!subject) throw new Error('Der Betreff ist nach dem Einsetzen leer.');

  const paragraphs = (source: string): string[] =>
    source
      .split(/\n[ \t]*\n\s*/)
      .map((block) =>
        block
          .split('\n')
          .filter((line) => !withoutPlace(line, values))
          .map((line) => fill(line).replace(/\r\n?/g, '\n'))
          .join('\n')
          .trim(),
      )
      .filter(Boolean);

  const body = paragraphs(template.body);
  if (body.length === 0) throw new Error('Der Text ist nach dem Einsetzen leer.');
  const closing = paragraphs(template.closing);

  const text: string[] = [];
  const html: string[] = [];
  const add = (lines: string[]) => {
    for (const line of lines) {
      text.push(line);
      html.push(`<p>${escapeMailText(line).replaceAll('\n', '<br>')}</p>`);
    }
  };
  const addAction = () => {
    if (!context.action) return;
    text.push(context.action.url);
    html.push(mailButton(context.action.url, context.action.label));
  };

  if (context.debugNote) add([context.debugNote]);
  add(body);
  if (context.facts) {
    text.push(context.facts.map(([label, value]) => `${label}: ${value}`).join('\n'));
    html.push(mailFacts(context.facts));
  }
  if (context.code) {
    text.push(`${context.code.value}\n${context.code.validity}`);
    html.push(mailCode(context.code.value, context.code.validity));
  }
  // Bei Rechnungen steht die Schaltfläche wie im Standard nach dem Folgetext.
  if (!context.facts) addAction();
  add(closing);
  if (context.facts) addAction();

  return {
    subject: context.debugNote ? `[DEBUG] ${subject}` : subject,
    text: text.join('\n\n'),
    html: html.join(''),
  };
}

/** Eigene Vorlage, sonst oder bei einem Fehler der Standard. */
export function applyMailTemplate(
  mail: MailContent & { template?: MailTemplateContext },
  stored: MailTemplateWrite | null,
  practice: MailPractice,
  onError: (error: unknown) => void = () => undefined,
): MailContent {
  const standard = { subject: mail.subject, text: mail.text, html: mail.html };
  if (!stored || !mail.template) return standard;
  try {
    const definition = mailTemplateDefinition(mail.template.kind);
    if (definition && sameMailTemplate(stored, definition.defaults)) return standard;
    return renderMailTemplate(mail.template, stored, practice);
  } catch (error) {
    onError(error);
    return standard;
  }
}

function withoutPlace(line: string, values: Partial<Record<string, string>>): boolean {
  return values['termin.ort'] === '' && /\{\{\s*termin\.ort\s*\}\}/.test(line);
}

/** Maskiert zusätzlich die Farbmarken des Layouts, damit der Text unverändert bleibt. */
function escapeMailText(value: string): string {
  return escapeHtml(value).replaceAll('__MAIL_', '_&#95;MAIL_');
}
