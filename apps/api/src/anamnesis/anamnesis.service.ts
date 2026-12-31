import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  todayInBerlin,
  type AnamnesisAnswers,
  type AnamnesisAuditValue,
  type AnamnesisDetail,
  type AnamnesisField,
  type AnamnesisLink,
  type AnamnesisListItem,
  type AnamnesisRecord,
  type AnamnesisTemplateDetail,
  type AnamnesisTemplateListItem,
  type AnamnesisTemplateOption,
  type AnamnesisTemplateRecord,
  type AnamnesisVersion,
  type PortalAnamnesis,
  type PortalAnamnesisItem,
  type PortalPrincipal,
} from '@hp/shared';
import { Prisma } from '@prisma/client';
import { hashResetToken, newResetToken } from '../auth/password';
import { diffRecords, toAuditChange } from '../audit/record';
import { SmtpMailer } from '../mail/smtp-mailer';
import { formatDateOnly, parseDateOnly } from '../patients/patient-rules';
import {
  PORTAL_LINK_INVALID,
  PORTAL_MAIL_FAILED,
  PORTAL_MAIL_MISSING,
  portalInviteMail,
  portalLoginExpiresAt,
  portalPageBase,
  usablePatientEmail,
} from '../portal/portal-mail';
import { assertPatientOpen, requireOpenPatient } from '../privacy/open-patient';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import type {
  AnamnesisCreateDto,
  AnamnesisTemplateWriteDto,
  AnamnesisUpdateDto,
} from './dto/anamnesis.dto';
import {
  anamnesisDraft,
  anamnesisExcerpt,
  answerText,
  answersError,
  completedAnswersError,
  emptyAnswers,
  fieldsSummary,
  parseStoredAnswers,
  parseStoredFields,
  templateDraft,
  templateError,
  workingAnswers,
  workingAnswersError,
} from './anamnesis-rules';

const TEMPLATE_ENTITY = 'anamnesis_template';
const ANAMNESIS_ENTITY = 'anamnesis';

type TemplateProfile = {
  name: string;
  active: boolean;
  fields: string;
};

@Injectable()
export class AnamnesisService {
  private readonly logger = new Logger(AnamnesisService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SmtpMailer) private readonly mail: SmtpMailer,
  ) {}

  listTemplates(): Promise<AnamnesisTemplateListItem[]> {
    return withDatabase(async () => {
      const rows = await this.prisma.anamnesisTemplate.findMany({
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
      return rows.map((row) => ({
        id: row.id,
        name: row.name,
        active: row.active,
        fieldCount: parseStoredFields(row.fields).length,
      }));
    });
  }

  templateOptions(): Promise<AnamnesisTemplateOption[]> {
    return withDatabase(async () => {
      const rows = await this.prisma.anamnesisTemplate.findMany({
        where: { active: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
      return rows.map((row) => ({
        id: row.id,
        name: row.name,
        fields: parseStoredFields(row.fields),
      }));
    });
  }

  templateDetail(id: number): Promise<AnamnesisTemplateDetail> {
    return withDatabase(async () => {
      const row = await this.prisma.anamnesisTemplate.findUnique({ where: { id } });
      if (!row) throw new NotFoundException('Vorlage nicht gefunden.');
      const audit = await this.prisma.auditEvent.findMany({
        where: { entityType: TEMPLATE_ENTITY, entityId: String(id) },
        orderBy: [{ at: 'desc' }, { id: 'desc' }],
      });
      return { ...toTemplateRecord(row), audit: audit.map(toAuditChange) };
    });
  }

  createTemplate(
    input: AnamnesisTemplateWriteDto,
    actor: string,
  ): Promise<AnamnesisTemplateRecord> {
    const error = templateError(input.name, input.fields);
    if (error) throw new UnprocessableEntityException(error);
    const draft = templateDraft(input.name, input.fields);
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        try {
          const row = await tx.anamnesisTemplate.create({
            data: {
              name: draft.name,
              active: true,
              fields: asJson(draft.fields),
              createdAt: new Date(),
              updatedAt: new Date(),
            },
          });
          await tx.auditEvent.create({
            data: {
              actor,
              at: new Date(),
              entityType: TEMPLATE_ENTITY,
              entityId: String(row.id),
              before: Prisma.JsonNull,
              after: templateProfile(row),
            },
          });
          return toTemplateRecord(row);
        } catch (caught) {
          throw nameConflict(caught);
        }
      }),
    );
  }

  updateTemplate(
    id: number,
    input: AnamnesisTemplateWriteDto,
    actor: string,
  ): Promise<AnamnesisTemplateRecord> {
    const error = templateError(input.name, input.fields);
    if (error) throw new UnprocessableEntityException(error);
    const draft = templateDraft(input.name, input.fields);
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await this.requireTemplate(tx, id);
        const next = {
          name: draft.name,
          active: current.active,
          fields: fieldsSummary(draft.fields),
        };
        const changed = diffRecords(templateProfile(current), next);
        if (!changed) return toTemplateRecord(current);
        try {
          const row = await tx.anamnesisTemplate.update({
            where: { id },
            data: {
              name: draft.name,
              fields: asJson(draft.fields),
              updatedAt: new Date(),
            },
          });
          await tx.auditEvent.create({
            data: {
              actor,
              at: new Date(),
              entityType: TEMPLATE_ENTITY,
              entityId: String(id),
              before: changed.before,
              after: changed.after,
            },
          });
          return toTemplateRecord(row);
        } catch (caught) {
          throw nameConflict(caught);
        }
      }),
    );
  }

  setTemplateActive(id: number, active: boolean, actor: string): Promise<AnamnesisTemplateRecord> {
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await this.requireTemplate(tx, id);
        if (current.active === active) return toTemplateRecord(current);
        const row = await tx.anamnesisTemplate.update({
          where: { id },
          data: { active, updatedAt: new Date() },
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: TEMPLATE_ENTITY,
            entityId: String(id),
            before: { active: current.active },
            after: { active: row.active },
          },
        });
        return toTemplateRecord(row);
      }),
    );
  }

  listForPatient(patientId: number): Promise<AnamnesisListItem[]> {
    return withDatabase(async () => {
      await this.requirePatient(this.prisma, patientId);
      const [rows, link] = await Promise.all([
        this.prisma.anamnesis.findMany({
          where: { patientId },
          include: anamnesisListInclude,
          orderBy: [{ recordedOn: 'desc' }, { id: 'desc' }],
        }),
        this.prisma.portalLoginToken.findFirst({
          where: { patientId, usedAt: null, expiresAt: { gt: new Date() } },
          orderBy: [{ expiresAt: 'desc' }, { id: 'desc' }],
        }),
      ]);
      return rows.map((row) => toListItem(row, link?.expiresAt ?? null));
    });
  }

  detail(id: number): Promise<AnamnesisDetail> {
    return withDatabase(async () => {
      const row = await this.prisma.anamnesis.findUnique({
        where: { id },
        include: anamnesisInclude,
      });
      if (!row) throw new NotFoundException('Anamnese nicht gefunden.');
      const audit = await this.prisma.auditEvent.findMany({
        where: { entityType: ANAMNESIS_ENTITY, entityId: String(id) },
        orderBy: [{ at: 'desc' }, { id: 'desc' }],
      });
      const versions = await this.prisma.anamnesisVersion.findMany({
        where: { anamnesisId: id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
      const record = toRecord(row);
      const mapped = versions.map((version) => toVersion(record.fields, version));
      return {
        ...record,
        audit: audit.map(toAuditChange),
        versions: mapped,
        fillStatus: fillStatusOf(row.portal, record.answers, versions[0]?.createdAt ?? null),
        changedAt: changedAtOf(
          mapped,
          record.answers,
          record.fields,
          row.updatedAt,
          row.portalLocked,
        ),
        portalLocked: row.portalLocked,
        link: row.portal ? await this.linkOf(row.patientId) : null,
      };
    });
  }

  assign(
    patientId: number,
    templateId: number,
    pageBase: string,
    actor: string,
  ): Promise<AnamnesisRecord> {
    if (!portalPageBase(pageBase)) {
      throw new UnprocessableEntityException('Der Portal-Link konnte nicht gebildet werden.');
    }
    return withDatabase(async () => {
      const prepared = await this.prisma.$transaction(async (tx) => {
        const patient = await tx.patient.findUnique({ where: { id: patientId } });
        if (!patient) throw new NotFoundException('Patient nicht gefunden.');
        assertPatientOpen(patient);
        if (!usablePatientEmail(patient.email)) {
          throw new UnprocessableEntityException(PORTAL_MAIL_MISSING);
        }
        const template = await tx.anamnesisTemplate.findUnique({ where: { id: templateId } });
        if (!template) throw new NotFoundException('Vorlage nicht gefunden.');
        if (!template.active) {
          throw new UnprocessableEntityException('Die Vorlage ist nicht mehr wählbar.');
        }
        const fields = parseStoredFields(template.fields);
        const answers = emptyAnswers(fields);
        const now = new Date();
        const issued = newResetToken();
        const row = await tx.anamnesis.create({
          data: {
            patientId,
            templateId: template.id,
            templateName: template.name,
            recordedOn: parseDateOnly(todayInBerlin()),
            fields: asJson(fields),
            answers: asJson(answers),
            portal: true,
            createdAt: now,
            updatedAt: now,
          },
          include: anamnesisInclude,
        });
        const token = await tx.portalLoginToken.create({
          data: {
            patientId,
            tokenHash: issued.tokenHash,
            expiresAt: portalLoginExpiresAt(now),
            createdAt: now,
          },
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: now,
            entityType: ANAMNESIS_ENTITY,
            entityId: String(row.id),
            before: Prisma.JsonNull,
            after: anamnesisProfile(formatDateOnly(row.recordedOn), template.name, fields, answers),
          },
        });
        return {
          row,
          tokenId: token.id,
          token: issued.token,
          email: patient.email.trim(),
          patientName: patient.name,
          templateName: template.name,
        };
      });
      const url = `${pageBase}/portal/anmelden?token=${encodeURIComponent(prepared.token)}`;
      const message = portalInviteMail({
        patientName: prepared.patientName,
        templateName: prepared.templateName,
        url,
      });
      try {
        await this.mail.sendPortalInvite({ to: prepared.email, ...message });
      } catch (error) {
        await this.discardAssignment(prepared.row.id, prepared.tokenId);
        const name = error instanceof Error ? error.name : 'Versand';
        this.logger.error(`Portal-Einladung an ${prepared.email} fehlgeschlagen (${name}).`);
        throw new UnprocessableEntityException(PORTAL_MAIL_FAILED);
      }
      return toRecord(prepared.row);
    });
  }

  /** Neuer Link für einen zugewiesenen Bogen. Bisherige Links des Patienten bleiben gültig. */
  async resend(
    id: number,
    recipient: string,
    pageBase: string,
    actor: string,
  ): Promise<AnamnesisDetail> {
    if (!portalPageBase(pageBase)) {
      throw new UnprocessableEntityException('Der Portal-Link konnte nicht gebildet werden.');
    }
    await withDatabase(async () => {
      const prepared = await this.prisma.$transaction(async (tx) => {
        const row = await tx.anamnesis.findUnique({ where: { id }, include: { patient: true } });
        if (!row) throw new NotFoundException('Anamnese nicht gefunden.');
        if (!row.portal) {
          throw new UnprocessableEntityException(
            'Nur ein zugewiesener Bogen hat einen Link zum Ausfüllen.',
          );
        }
        assertPatientOpen(row.patient);
        if (!usablePatientEmail(row.patient.email)) {
          throw new UnprocessableEntityException(PORTAL_MAIL_MISSING);
        }
        const email = row.patient.email.trim();
        if (email !== recipient.trim()) {
          throw new UnprocessableEntityException(
            'Die E-Mail-Adresse des Patienten hat sich geändert. Es wurde keine E-Mail versendet. Bitte die Seite neu laden.',
          );
        }
        const now = new Date();
        const issued = newResetToken();
        const token = await tx.portalLoginToken.create({
          data: {
            patientId: row.patientId,
            tokenHash: issued.tokenHash,
            expiresAt: portalLoginExpiresAt(now),
            createdAt: now,
          },
        });
        return {
          token,
          plain: issued.token,
          email,
          patientName: row.patient.name,
          templateName: row.templateName,
        };
      });
      const url = `${pageBase}/portal/anmelden?token=${encodeURIComponent(prepared.plain)}`;
      const message = portalInviteMail({
        patientName: prepared.patientName,
        templateName: prepared.templateName,
        url,
      });
      try {
        await this.mail.sendPortalInvite({ to: prepared.email, ...message });
      } catch (error) {
        await this.prisma.portalLoginToken
          .deleteMany({ where: { id: prepared.token.id } })
          .catch(() => undefined);
        const name = error instanceof Error ? error.name : 'Versand';
        this.logger.error(`Erneuter Portal-Link an ${prepared.email} fehlgeschlagen (${name}).`);
        throw new UnprocessableEntityException(
          'Die E-Mail konnte nicht versendet werden. Es ist kein neuer Link entstanden.',
        );
      }
      await this.prisma.auditEvent.create({
        data: {
          actor,
          at: new Date(),
          entityType: ANAMNESIS_ENTITY,
          entityId: String(id),
          before: Prisma.JsonNull,
          after: {
            linkRecipient: prepared.email,
            linkExpiresAt: prepared.token.expiresAt.toISOString(),
          },
        },
      });
    });
    return this.detail(id);
  }

  private async linkOf(patientId: number): Promise<AnamnesisLink> {
    const now = new Date();
    const [patient, valid, latest] = await Promise.all([
      this.prisma.patient.findUniqueOrThrow({
        where: { id: patientId },
        select: { email: true, deletionRequestedAt: true },
      }),
      this.prisma.portalLoginToken.findFirst({
        where: { patientId, usedAt: null, expiresAt: { gt: now } },
        orderBy: [{ expiresAt: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.portalLoginToken.findFirst({
        where: { patientId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
    ]);
    const target = {
      recipient: usablePatientEmail(patient.email) ? patient.email.trim() : null,
      resendable: patient.deletionRequestedAt === null,
    };
    if (valid) return { ...target, state: 'valid', at: valid.expiresAt.toISOString() };
    if (!latest) return { ...target, state: 'none', at: null };
    if (latest.usedAt) return { ...target, state: 'used', at: latest.usedAt.toISOString() };
    return { ...target, state: 'expired', at: latest.expiresAt.toISOString() };
  }

  listPortal(patientId: number): Promise<PortalAnamnesisItem[]> {
    return withDatabase(async () => {
      const rows = await this.prisma.anamnesis.findMany({
        where: { patientId, portal: true },
        include: {
          versions: {
            select: { createdAt: true },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          },
        },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      });
      return rows.map((row) => ({
        id: row.id,
        templateName: row.templateName,
        versionCount: row.versions.length,
        lastVersionAt: row.versions[0] ? row.versions[0].createdAt.toISOString() : null,
        submitted: row.portalLocked,
      }));
    });
  }

  readPortal(patientId: number, id: number): Promise<PortalAnamnesis> {
    return withDatabase(async () => {
      const row = await this.prisma.anamnesis.findFirst({
        where: { id, patientId, portal: true },
        include: {
          versions: {
            select: { createdAt: true },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: 1,
          },
        },
      });
      if (!row) throw new NotFoundException('Anamnese nicht gefunden.');
      const fields = parseStoredFields(row.fields);
      return portalSheet(row, fields);
    });
  }

  savePortalAnswers(patientId: number, id: number, answers: unknown): Promise<PortalAnamnesis> {
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await this.requirePortal(tx, patientId, id);
        if (current.portalLocked) {
          throw new UnprocessableEntityException(
            'Der Bogen ist abgeschlossen. Wählen Sie „Angaben ändern“, um ihn wieder zu öffnen.',
          );
        }
        const fields = parseStoredFields(current.fields);
        const error = workingAnswersError(fields, answers);
        if (error) throw new UnprocessableEntityException(error);
        const next = workingAnswers(fields, answers);
        const stored = parseStoredAnswers(fields, current.answers);
        if (sameAnswers(stored, next)) {
          return portalSheet(current, fields, stored);
        }
        const row = await tx.anamnesis.update({
          where: { id },
          data: { answers: asJson(next), updatedAt: new Date() },
        });
        return portalSheet({ ...row, versions: current.versions }, fields, next);
      }),
    );
  }

  finishPortal(patientId: number, id: number, answers: unknown): Promise<PortalAnamnesisItem> {
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await this.requirePortal(tx, patientId, id);
        if (current.portalLocked) {
          throw new UnprocessableEntityException('Der Bogen ist bereits abgeschlossen.');
        }
        const patient = await tx.patient.findUnique({
          where: { id: patientId },
          select: { name: true },
        });
        if (!patient) throw new NotFoundException('Patient nicht gefunden.');
        const fields = parseStoredFields(current.fields);
        const error = completedAnswersError(fields, answers);
        if (error) throw new UnprocessableEntityException(error);
        const next = workingAnswers(fields, answers);
        const stored = parseStoredAnswers(fields, current.answers);
        const previous = await tx.anamnesisVersion.findFirst({
          where: { anamnesisId: id },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        });
        const now = new Date();
        await tx.anamnesisVersion.create({
          data: { anamnesisId: id, answers: asJson(next), createdAt: now },
        });
        await tx.anamnesis.update({
          where: { id },
          data: { answers: asJson(next), portalLocked: true, updatedAt: now },
        });
        const before = versionProfile(
          fields,
          stored,
          previous ? previous.createdAt.toISOString() : null,
        );
        const after = versionProfile(fields, next, now.toISOString());
        const changed = diffRecords(before, after);
        if (changed) {
          await tx.auditEvent.create({
            data: {
              actor: patient.name,
              at: now,
              entityType: ANAMNESIS_ENTITY,
              entityId: String(id),
              before: changed.before,
              after: changed.after,
            },
          });
        }
        const versionCount = await tx.anamnesisVersion.count({ where: { anamnesisId: id } });
        return {
          id,
          templateName: current.templateName,
          versionCount,
          lastVersionAt: now.toISOString(),
          submitted: true,
        };
      }),
    );
  }

  reopenPortal(patientId: number, id: number): Promise<PortalAnamnesis> {
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await this.requirePortal(tx, patientId, id);
        const fields = parseStoredFields(current.fields);
        if (!current.portalLocked) return portalSheet(current, fields);
        const versions = await tx.anamnesisVersion.count({ where: { anamnesisId: id } });
        if (versions === 0) {
          throw new UnprocessableEntityException('Der Bogen ist noch nicht abgeschlossen.');
        }
        const row = await tx.anamnesis.update({
          where: { id },
          data: { portalLocked: false, updatedAt: new Date() },
        });
        return portalSheet({ ...row, versions: current.versions }, fields);
      }),
    );
  }

  redeemPortalLink(token: string, now = new Date()): Promise<PortalPrincipal> {
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const row = await tx.portalLoginToken.findUnique({
          where: { tokenHash: hashResetToken(token) },
          include: { patient: { select: { id: true, name: true } } },
        });
        if (!row || row.usedAt !== null || row.expiresAt.getTime() <= now.getTime()) {
          throw new UnprocessableEntityException(PORTAL_LINK_INVALID);
        }
        const consumed = await tx.portalLoginToken.updateMany({
          where: { id: row.id, usedAt: null, expiresAt: { gt: now } },
          data: { usedAt: now },
        });
        if (consumed.count !== 1) throw new UnprocessableEntityException(PORTAL_LINK_INVALID);
        return { patientId: row.patient.id, name: row.patient.name };
      }),
    );
  }

  private async discardAssignment(anamnesisId: number, tokenId: number): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.portalLoginToken.deleteMany({ where: { id: tokenId } });
      await tx.auditEvent.deleteMany({
        where: { entityType: ANAMNESIS_ENTITY, entityId: String(anamnesisId) },
      });
      await tx.anamnesis.delete({ where: { id: anamnesisId } });
    });
  }

  create(patientId: number, input: AnamnesisCreateDto, actor: string): Promise<AnamnesisRecord> {
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        await requireOpenPatient(tx, patientId);
        const template = await tx.anamnesisTemplate.findUnique({
          where: { id: input.templateId },
        });
        if (!template) throw new NotFoundException('Vorlage nicht gefunden.');
        if (!template.active) {
          throw new UnprocessableEntityException('Die Vorlage ist nicht mehr wählbar.');
        }
        const fields = parseStoredFields(template.fields);
        const draft = draftOrThrow(fields, input.date, input.answers);
        const row = await tx.anamnesis.create({
          data: {
            patientId,
            templateId: template.id,
            templateName: template.name,
            recordedOn: parseDateOnly(draft.date),
            fields: asJson(fields),
            answers: asJson(draft.answers),
            createdAt: new Date(),
            updatedAt: new Date(),
          },
          include: anamnesisInclude,
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: ANAMNESIS_ENTITY,
            entityId: String(row.id),
            before: Prisma.JsonNull,
            after: anamnesisProfile(draft.date, template.name, fields, draft.answers),
          },
        });
        return toRecord(row);
      }),
    );
  }

  update(id: number, input: AnamnesisUpdateDto, actor: string): Promise<AnamnesisRecord> {
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await this.requireAnamnesis(tx, id);
        const fields = parseStoredFields(current.fields);
        const draft = draftOrThrow(fields, input.date, input.answers);
        const before = anamnesisProfile(
          formatDateOnly(current.recordedOn),
          current.templateName,
          fields,
          parseStoredAnswers(fields, current.answers),
        );
        const after = anamnesisProfile(draft.date, current.templateName, fields, draft.answers);
        const changed = diffRecords(before, after);
        if (!changed) return toRecord(current);
        const row = await tx.anamnesis.update({
          where: { id },
          data: {
            recordedOn: parseDateOnly(draft.date),
            answers: asJson(draft.answers),
            updatedAt: new Date(),
          },
          include: anamnesisInclude,
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: ANAMNESIS_ENTITY,
            entityId: String(id),
            before: changed.before,
            after: changed.after,
          },
        });
        return toRecord(row);
      }),
    );
  }

  private async requirePatient(
    tx: Prisma.TransactionClient | PrismaService,
    patientId: number,
  ): Promise<void> {
    const patient = await tx.patient.findUnique({
      where: { id: patientId },
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('Patient nicht gefunden.');
  }

  private async requireTemplate(
    tx: Prisma.TransactionClient,
    id: number,
  ): Promise<Prisma.AnamnesisTemplateGetPayload<object>> {
    const current = await tx.anamnesisTemplate.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Vorlage nicht gefunden.');
    return current;
  }

  private async requireAnamnesis(tx: Prisma.TransactionClient, id: number): Promise<AnamnesisRow> {
    const current = await tx.anamnesis.findUnique({ where: { id }, include: anamnesisInclude });
    if (!current) throw new NotFoundException('Anamnese nicht gefunden.');
    return current;
  }

  private async requirePortal(
    tx: Prisma.TransactionClient,
    patientId: number,
    id: number,
  ): Promise<
    Prisma.AnamnesisGetPayload<{
      include: {
        versions: {
          select: { createdAt: true };
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }];
          take: 1;
        };
      };
    }>
  > {
    const current = await tx.anamnesis.findFirst({
      where: { id, patientId, portal: true },
      include: {
        versions: {
          select: { createdAt: true },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1,
        },
      },
    });
    if (!current) throw new NotFoundException('Anamnese nicht gefunden.');
    return current;
  }
}

const anamnesisInclude = { patient: { select: { name: true } } } satisfies Prisma.AnamnesisInclude;
const anamnesisListInclude = {
  patient: { select: { name: true } },
  versions: { orderBy: [{ createdAt: 'desc' as const }, { id: 'desc' as const }] },
} satisfies Prisma.AnamnesisInclude;

type AnamnesisRow = Prisma.AnamnesisGetPayload<{ include: typeof anamnesisInclude }>;
type AnamnesisListRow = Prisma.AnamnesisGetPayload<{ include: typeof anamnesisListInclude }>;

function draftOrThrow(fields: AnamnesisField[], date: string, answers: unknown) {
  const error = answersError(fields, date, answers, todayInBerlin());
  if (error) throw new UnprocessableEntityException(error);
  return anamnesisDraft(date, fields, answers);
}

function toTemplateRecord(
  row: Prisma.AnamnesisTemplateGetPayload<object>,
): AnamnesisTemplateRecord {
  return {
    id: row.id,
    name: row.name,
    active: row.active,
    fields: parseStoredFields(row.fields),
  };
}

function templateProfile(row: Prisma.AnamnesisTemplateGetPayload<object>): TemplateProfile {
  return {
    name: row.name,
    active: row.active,
    fields: fieldsSummary(parseStoredFields(row.fields)),
  };
}

function toListItem(row: AnamnesisListRow, linkExpiresAt: Date | null): AnamnesisListItem {
  const fields = parseStoredFields(row.fields);
  const answers = parseStoredAnswers(fields, row.answers);
  const completedAt = row.versions[0]?.createdAt ?? null;
  const fillStatus = fillStatusOf(row.portal, answers, completedAt);
  return {
    id: row.id,
    patientId: row.patientId,
    patientName: row.patient.name,
    templateName: row.templateName,
    date: formatDateOnly(row.recordedOn),
    excerpt: anamnesisExcerpt(fields, answers),
    portal: row.portal,
    fillStatus,
    completedAt: completedAt ? completedAt.toISOString() : null,
    changedAt: changedAtOf(
      row.versions.map((version) => ({
        answers: parseStoredAnswers(fields, version.answers),
        at: version.createdAt.toISOString(),
      })),
      answers,
      fields,
      row.updatedAt,
      row.portalLocked,
    ),
    linkExpiresAt:
      row.portal && (fillStatus === 'open' || fillStatus === 'started') && linkExpiresAt
        ? linkExpiresAt.toISOString()
        : null,
  };
}

function fillStatusOf(
  portal: boolean,
  answers: AnamnesisAnswers,
  completedAt: Date | null,
): AnamnesisListItem['fillStatus'] {
  if (!portal) return 'practice';
  if (completedAt) return 'completed';
  const started = Object.values(answers).some((value) => {
    if (value === null || value === undefined) return false;
    if (typeof value === 'string') return value.trim().length > 0;
    if (Array.isArray(value)) return value.length > 0;
    return false;
  });
  return started ? 'started' : 'open';
}

function toRecord(row: AnamnesisRow): AnamnesisRecord {
  const fields = parseStoredFields(row.fields);
  return {
    id: row.id,
    patientId: row.patientId,
    patientName: row.patient.name,
    templateId: row.templateId,
    templateName: row.templateName,
    date: formatDateOnly(row.recordedOn),
    fields,
    answers: parseStoredAnswers(fields, row.answers),
    portal: row.portal,
  };
}

function toVersion(
  fields: AnamnesisField[],
  row: { id: number; answers: Prisma.JsonValue; createdAt: Date },
): AnamnesisVersion {
  return {
    id: row.id,
    at: row.createdAt.toISOString(),
    answers: parseStoredAnswers(fields, row.answers),
  };
}

function versionProfile(
  fields: AnamnesisField[],
  answers: AnamnesisAnswers,
  versionAt: string | null,
): Record<string, AnamnesisAuditValue> {
  const profile: Record<string, AnamnesisAuditValue> = {};
  for (const field of fields) profile[field.key] = answerText(field, answers);
  if (versionAt) profile.versionAt = versionAt;
  return profile;
}

function sameAnswers(left: AnamnesisAnswers, right: AnamnesisAnswers): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function portalSheet(
  row: {
    id: number;
    templateName: string;
    answers: Prisma.JsonValue;
    portalLocked: boolean;
    versions?: { createdAt: Date }[];
  },
  fields: AnamnesisField[],
  answers = parseStoredAnswers(fields, row.answers),
): PortalAnamnesis {
  return {
    id: row.id,
    templateName: row.templateName,
    fields,
    answers,
    submitted: row.portalLocked,
    lastVersionAt: row.versions?.[0] ? row.versions[0].createdAt.toISOString() : null,
  };
}

function changedAtOf(
  versions: { answers: AnamnesisAnswers; at: string }[],
  answers: AnamnesisAnswers,
  fields: AnamnesisField[],
  updatedAt: Date,
  portalLocked: boolean,
): string | null {
  const latest = versions[0];
  if (!latest) return null;
  if (!portalLocked || !sameAnswers(parseStoredAnswers(fields, latest.answers), answers)) {
    return updatedAt.toISOString();
  }
  return versions.length > 1 ? latest.at : null;
}

function anamnesisProfile(
  date: string,
  templateName: string,
  fields: AnamnesisField[],
  answers: AnamnesisAnswers,
): Record<string, AnamnesisAuditValue> {
  const profile: Record<string, AnamnesisAuditValue> = { date, templateName };
  for (const field of fields) profile[field.key] = answerText(field, answers);
  return profile;
}

function asJson(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

function nameConflict(error: unknown): unknown {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    return new UnprocessableEntityException('Eine Vorlage mit diesem Namen gibt es schon.');
  }
  return error;
}
