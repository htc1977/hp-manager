import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MAIL_TEMPLATES,
  mailTemplateDefinition,
  mailTemplateError,
  type MailTemplateKind,
} from '@hp/shared';
import { appointmentReminderMail } from '../appointments/appointment-reminder-mail';
import { staffOtpMail } from '../auth/staff-otp';
import { downloadCodeMail } from '../download/download-mail';
import { portalOtpMail } from '../portal/portal-mail';
import { wrapMailHtml, type MailPractice } from './mail-layout';
import { sampleMail } from './mail-samples';
import { applyMailTemplate, renderMailTemplate, type TemplatedMail } from './mail-template';

const practice: MailPractice = {
  name: 'Praxis Linde',
  street: 'Lindenweg 4',
  postalCode: '10115',
  city: 'Berlin',
  email: '',
  phone: '',
};

const standard = (mail: TemplatedMail) => ({
  subject: mail.subject,
  text: mail.text,
  html: mail.html,
});

const custom = (body: string, subject = 'Eigener Betreff', closing = '') => ({
  subject,
  body,
  closing,
});

function definition(kind: MailTemplateKind) {
  const found = mailTemplateDefinition(kind);
  assert.ok(found);
  return found;
}

function plain(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&');
}

describe('E-Mail-Vorlagen', () => {
  it('deckt alle elf Mail-Arten ab', () => {
    assert.equal(MAIL_TEMPLATES.length, 11);
    for (const item of MAIL_TEMPLATES) assert.equal(sampleMail(item.kind).template.kind, item.kind);
  });

  it('bildet mit den Standardtexten die heutigen Mails ab', () => {
    for (const item of MAIL_TEMPLATES) {
      const mail = sampleMail(item.kind);
      assert.equal(mailTemplateError(item, item.defaults), null, item.kind);
      const rendered = renderMailTemplate(mail.template, item.defaults, practice);
      assert.equal(rendered.subject, mail.subject, item.kind);
      const paragraphs = (html: string) => html.match(/<p>[^<]*<\/p>/g);
      assert.deepEqual(paragraphs(rendered.html), paragraphs(mail.html), item.kind);
    }
  });

  it('versendet ohne eigene Vorlage unverändert den Standard', () => {
    for (const item of MAIL_TEMPLATES) {
      const mail = sampleMail(item.kind);
      assert.deepEqual(applyMailTemplate(mail, null, practice), standard(mail));
      assert.deepEqual(applyMailTemplate(mail, item.defaults, practice), standard(mail));
    }
    assert.equal(sampleMail('invoice').subject, 'Rechnung 2026-0042');
    assert.match(sampleMail('invoice').text, /Zahlbar bis zum 16\.11\.2026\.$/);
  });

  it('setzt alle Platzhalter jeder Art ein', () => {
    for (const item of MAIL_TEMPLATES) {
      const body = item.placeholders.map((key) => `{{ ${key} }}`).join(' | ');
      const rendered = renderMailTemplate(sampleMail(item.kind).template, custom(body), practice);
      assert.doesNotMatch(rendered.text, /\{\{/);
      assert.match(rendered.text, /Praxis Linde \| Lindenweg 4, 10115 Berlin/);
    }
  });

  it('lehnt unbekannte, unvollständige und feste Platzhalter ab', () => {
    const invoice = definition('invoice');
    assert.match(mailTemplateError(invoice, custom('{{termin.ort}}')) ?? '', /Unbekannter/);
    assert.match(mailTemplateError(invoice, custom('ok', '{{x}}')) ?? '', /\{\{x\}\}/);
    assert.match(mailTemplateError(invoice, custom('ok', 'ok', '{{toString}}')) ?? '', /toString/);
    assert.match(mailTemplateError(invoice, custom('{{patient.name')) ?? '', /unvollständig/);
    assert.match(mailTemplateError(invoice, custom('{{link}}')) ?? '', /Layout/);
    assert.match(mailTemplateError(definition('portal_code'), custom('{{code}}')) ?? '', /Layout/);
    assert.ok(mailTemplateError(invoice, custom('  ')));
    assert.ok(mailTemplateError(invoice, custom('ok', 'a\nb')));
    assert.ok(mailTemplateError(definition('smtp_test'), custom('ok', 'ok', 'danach')));
  });

  it('enthält immer Code, Link, Schaltfläche und Übersicht', () => {
    for (const item of MAIL_TEMPLATES) {
      const { template } = sampleMail(item.kind);
      const rendered = renderMailTemplate(template, custom('Nur ein Satz.'), practice);
      if (template.code) {
        assert.ok(rendered.text.includes(template.code.value));
        assert.ok(rendered.html.includes(template.code.value));
        assert.ok(rendered.text.includes(template.code.validity));
      }
      if (template.action) {
        assert.ok(rendered.text.includes(template.action.url));
        assert.ok(rendered.html.includes(`href="${template.action.url}"`));
        assert.ok(rendered.html.includes(`>${template.action.label}</a>`));
      }
      for (const [, value] of template.facts ?? []) {
        assert.ok(rendered.text.includes(value));
        assert.ok(plain(rendered.html).includes(value));
      }
    }
  });

  it('hält Text und HTML gleich und maskiert HTML', () => {
    const { template } = sampleMail('portal_invite');
    const rendered = renderMailTemplate(
      template,
      custom('Hallo <b>{{patient.name}}</b>\nZeile & mehr\n\nZweiter Absatz', 'Hi', 'Schluss'),
      practice,
    );
    assert.equal(
      rendered.text,
      `Hallo <b>Erika Mustermann</b>\nZeile & mehr\n\nZweiter Absatz\n\n${template.action?.url}\n\nSchluss`,
    );
    assert.match(
      rendered.html,
      /^<p>Hallo &lt;b&gt;Erika Mustermann&lt;\/b&gt;<br>Zeile &amp; mehr<\/p><p>Zweiter Absatz<\/p><table/,
    );
    assert.match(rendered.html, /<p>Schluss<\/p>$/);

    const invoice = renderMailTemplate(
      sampleMail('invoice').template,
      custom('Vorne', 'Hi', 'Mitte'),
      practice,
    );
    assert.ok(invoice.text.indexOf('Nummer:') < invoice.text.indexOf('Mitte'));
    assert.ok(invoice.text.indexOf('Mitte') < invoice.text.indexOf('https://'));
    assert.ok(invoice.html.indexOf('Mitte') < invoice.html.indexOf('href='));
  });

  it('lässt Farbmarken des Layouts im Text stehen', () => {
    const rendered = renderMailTemplate(
      sampleMail('smtp_test').template,
      custom('__MAIL_INK__'),
      practice,
    );
    assert.match(wrapMailHtml(rendered.html, { practice, logoCid: null }), /_&#95;MAIL_INK__/);
  });

  it('lässt die Zeile mit dem Ort weg, wenn er fehlt', () => {
    const mail = appointmentReminderMail({
      patientName: 'Nora',
      title: 'Termin',
      startsAt: new Date('2026-11-10T09:30:00Z'),
      location: ' ',
    });
    const rendered = renderMailTemplate(
      mail.template,
      custom('Bis {{termin.beginn}}\nOrt: {{termin.ort}}\n\n{{termin.ort}}'),
      practice,
    );
    assert.equal(rendered.text, 'Bis 10.11.2026, 10:30');
  });

  it('behält die Debug-Kennzeichnung', () => {
    for (const build of [downloadCodeMail, portalOtpMail, staffOtpMail]) {
      const mail = build({ code: '654321', minutes: 10, debug: true });
      const rendered = applyMailTemplate(mail, custom('Ihr Code'), practice);
      const note = mail.text.split('\n\n')[0] ?? '';
      assert.match(note, /Debug-Ablage/);
      assert.equal(rendered.subject, '[DEBUG] Eigener Betreff');
      assert.ok(rendered.text.startsWith(note));
      assert.ok(rendered.html.startsWith(`<p>${note}</p>`));
    }
  });

  it('fällt bei einer fehlerhaften eigenen Vorlage auf den Standard zurück', () => {
    const mail = sampleMail('portal_code');
    const errors: unknown[] = [];
    for (const broken of [
      custom('{{unbekannt}}'),
      custom(''),
      custom('ok', '{{praxis.telefon}}'),
    ]) {
      assert.deepEqual(
        applyMailTemplate(mail, broken, practice, (error) => errors.push(error)),
        standard(mail),
      );
    }
    assert.deepEqual(
      applyMailTemplate(mail, custom('ok', '{{praxis.name}}'), { ...practice, name: '' }, (error) =>
        errors.push(error),
      ),
      standard(mail),
    );
    assert.equal(errors.length, 4);
  });
});
