import {
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  MAIL_TEMPLATES,
  isMailTemplateKind,
  mailTemplateDefinition,
  mailTemplateError,
  normalizeMailTemplate,
  sameMailTemplate,
  type MailTemplateDetail,
  type MailTemplateKind,
  type MailTemplateListItem,
  type MailTemplatePreview,
  type MailTemplateWrite,
} from '@hp/shared';
import { diffRecords, toAuditChange } from '../audit/record';
import { MAIL_LOGO_CID, wrapMailHtml } from '../mail/mail-layout';
import { sampleMail } from '../mail/mail-samples';
import { renderMailTemplate } from '../mail/mail-template';
import { SmtpMailer } from '../mail/smtp-mailer';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import type { MailTemplateDto } from './dto/mail-template.dto';

const ENTITY = 'mail_template';

@Injectable()
export class MailTemplateService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SmtpMailer) private readonly mailer: SmtpMailer,
  ) {}

  list(): Promise<MailTemplateListItem[]> {
    return withDatabase(async () => {
      const rows = await this.prisma.mailTemplate.findMany();
      return MAIL_TEMPLATES.map((item) => {
        const row = rows.find((entry) => entry.kind === item.kind);
        return {
          kind: item.kind,
          label: item.label,
          subject: row?.subject ?? item.defaults.subject,
          customized: row !== undefined,
        };
      });
    });
  }

  detail(name: string): Promise<MailTemplateDetail> {
    const { kind, defaults } = definitionOf(name);
    return withDatabase(async () => {
      const [row, audit] = await Promise.all([
        this.prisma.mailTemplate.findUnique({ where: { kind } }),
        this.prisma.auditEvent.findMany({
          where: { entityType: ENTITY, entityId: kind },
          orderBy: [{ at: 'desc' }, { id: 'desc' }],
        }),
      ]);
      return {
        kind,
        customized: row !== null,
        content: contentOf(row ?? defaults),
        audit: audit.map(toAuditChange),
      };
    });
  }

  save(name: string, input: MailTemplateDto, actor: string): Promise<MailTemplateDetail> {
    const { kind, defaults, content } = checked(name, input);
    return this.store(kind, sameMailTemplate(content, defaults) ? null : content, actor);
  }

  reset(name: string, actor: string): Promise<MailTemplateDetail> {
    return this.store(definitionOf(name).kind, null, actor);
  }

  async preview(name: string, input: MailTemplateDto): Promise<MailTemplatePreview> {
    const { kind, defaults, content } = checked(name, input);
    const sample = sampleMail(kind);
    const { layout, logoUrl } = await this.mailer.previewLayout();
    let mail = { subject: sample.subject, text: sample.text, html: sample.html };
    if (!sameMailTemplate(content, defaults)) {
      try {
        mail = renderMailTemplate(sample.template, content, layout.practice);
      } catch (error) {
        throw new UnprocessableEntityException(
          error instanceof Error ? error.message : 'Die Vorschau ist fehlgeschlagen.',
        );
      }
    }
    const html = wrapMailHtml(mail.html, layout);
    return {
      ...mail,
      html: logoUrl ? html.replace(`cid:${MAIL_LOGO_CID}`, logoUrl) : html,
    };
  }

  private async store(
    kind: MailTemplateKind,
    next: MailTemplateWrite | null,
    actor: string,
  ): Promise<MailTemplateDetail> {
    const { defaults } = definitionOf(kind);
    await withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await tx.mailTemplate.findUnique({ where: { kind } });
        if (!current && !next) return;
        const changed = diffRecords(
          { ...contentOf(current ?? defaults), customized: current !== null },
          { ...contentOf(next ?? defaults), customized: next !== null },
        );
        if (!changed) return;
        if (next) {
          const data = { ...next, updatedAt: new Date() };
          await tx.mailTemplate.upsert({
            where: { kind },
            update: data,
            create: { kind, ...data },
          });
        } else {
          await tx.mailTemplate.delete({ where: { kind } });
        }
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: ENTITY,
            entityId: kind,
            before: changed.before,
            after: changed.after,
          },
        });
      }),
    );
    return this.detail(kind);
  }
}

function contentOf(value: MailTemplateWrite): MailTemplateWrite {
  return { subject: value.subject, body: value.body, closing: value.closing };
}

function definitionOf(name: string) {
  const definition = mailTemplateDefinition(name);
  if (!definition || !isMailTemplateKind(name)) {
    throw new NotFoundException('E-Mail-Vorlage nicht gefunden.');
  }
  return { kind: name, definition, defaults: definition.defaults as MailTemplateWrite };
}

function checked(name: string, input: MailTemplateDto) {
  const found = definitionOf(name);
  const content = normalizeMailTemplate({
    subject: input.subject,
    body: input.body,
    closing: input.closing ?? '',
  });
  const error = mailTemplateError(found.definition, content);
  if (error) throw new UnprocessableEntityException(error);
  return { ...found, content };
}
