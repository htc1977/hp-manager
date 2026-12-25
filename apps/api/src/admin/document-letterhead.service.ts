import {
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  DOCUMENT_TEMPLATE_KIND_KEYS,
  defaultDocumentLetterhead,
  documentLetterheadError,
  isDocumentPageSize,
  isDocumentTemplateKind,
  roundDocumentLetterhead,
  type AppConfig,
  type DocumentLetterheadKindView,
  type DocumentLetterheadLayout,
  type DocumentLetterheadView,
  type DocumentTemplateKind,
  type LetterheadKind,
} from '@hp/shared';
import { Prisma } from '@prisma/client';
import { APP_CONFIG } from '../config/app-config';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import {
  documentLetterheadDir,
  documentLetterheadSlot,
  letterheadDir,
  listLetterheads,
  readLetterhead,
  readLetterheadFile,
  removeLetterhead,
  saveLetterhead,
  type LetterheadFile,
} from './letterhead-store';

const ENTITY = 'document_letterhead';

@Injectable()
export class DocumentLetterheadService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  read(): Promise<DocumentLetterheadView> {
    return withDatabase(() => this.current());
  }

  layout(kind: DocumentTemplateKind): Promise<DocumentLetterheadLayout> {
    return withDatabase(async () => layoutFromRow(await this.ensureRow(kind)));
  }

  letterheads(
    kind: DocumentTemplateKind,
  ): Promise<{ first: LetterheadFile | null; follow: LetterheadFile | null }> {
    const dir = this.dir();
    return Promise.all([
      readLetterhead(dir, documentLetterheadSlot(kind, 'first')),
      readLetterhead(dir, documentLetterheadSlot(kind, 'follow')),
    ]).then(([first, follow]) => ({ first, follow }));
  }

  save(
    kind: DocumentTemplateKind,
    input: Omit<DocumentLetterheadLayout, 'kind'>,
    actor: string,
  ): Promise<DocumentLetterheadView> {
    const layout = roundDocumentLetterhead({ ...input, kind });
    const problem = documentLetterheadError(layout);
    if (problem) throw new UnprocessableEntityException(problem);
    return withDatabase(async () => {
      const before = layoutFromRow(await this.ensureRow(kind));
      if (sameLayout(before, layout)) return this.current();
      await this.prisma.$transaction(async (tx) => {
        await tx.documentLetterhead.update({
          where: { kind },
          data: layoutData(layout),
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: ENTITY,
            entityId: kind,
            before: layoutJson(before),
            after: layoutJson(layout),
          },
        });
      });
      return this.current();
    });
  }

  async upload(
    kind: DocumentTemplateKind,
    page: 'first' | 'follow',
    bytes: Buffer,
    actor: string,
  ): Promise<DocumentLetterheadView> {
    const dir = this.dir();
    const slot = documentLetterheadSlot(kind, page);
    const previous = await readLetterheadFile(dir, slot);
    try {
      await saveLetterhead(dir, slot, bytes);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Nur SVG oder PDF, höchstens 8 MB, ohne Skript.';
      throw new UnprocessableEntityException(message);
    }
    const stored = await readLetterheadFile(dir, slot);
    await withDatabase(() =>
      this.prisma.auditEvent.create({
        data: {
          actor,
          at: new Date(),
          entityType: ENTITY,
          entityId: kind,
          before: { slot: page, kind: previous?.kind ?? null },
          after: { slot: page, kind: stored?.kind ?? null },
        },
      }),
    );
    return this.current();
  }

  async remove(
    kind: DocumentTemplateKind,
    page: 'first' | 'follow',
    actor: string,
  ): Promise<DocumentLetterheadView> {
    const dir = this.dir();
    const slot = documentLetterheadSlot(kind, page);
    const previous = await readLetterheadFile(dir, slot);
    if (!previous) return this.current();
    await removeLetterhead(dir, slot);
    await withDatabase(() =>
      this.prisma.auditEvent.create({
        data: {
          actor,
          at: new Date(),
          entityType: ENTITY,
          entityId: kind,
          before: { slot: page, kind: previous.kind },
          after: { slot: page, kind: null },
        },
      }),
    );
    return this.current();
  }

  async copyToOthers(kind: DocumentTemplateKind, actor: string): Promise<DocumentLetterheadView> {
    const source = await this.letterheads(kind);
    for (const other of DOCUMENT_TEMPLATE_KIND_KEYS) {
      if (other === kind) continue;
      for (const page of ['first', 'follow'] as const) {
        const file = page === 'first' ? source.first : source.follow;
        if (file) {
          const bytes = file.kind === 'pdf' ? file.bytes : Buffer.from(file.svg, 'utf8');
          await this.upload(other, page, bytes, actor);
        } else await this.remove(other, page, actor);
      }
    }
    await this.copyFilesToInvoice(source, actor);
    return this.current();
  }

  async copyFromInvoice(actor: string): Promise<DocumentLetterheadView> {
    const dir = letterheadDir(this.config.paths.data);
    const [first, follow] = await Promise.all([
      readLetterheadFile(dir, 'letterhead-first'),
      readLetterheadFile(dir, 'letterhead-follow'),
    ]);
    for (const kind of DOCUMENT_TEMPLATE_KIND_KEYS) {
      if (first) await this.upload(kind, 'first', first.bytes, actor);
      else await this.remove(kind, 'first', actor);
      if (follow) await this.upload(kind, 'follow', follow.bytes, actor);
      else await this.remove(kind, 'follow', actor);
    }
    return this.current();
  }

  private async copyFilesToInvoice(
    source: { first: LetterheadFile | null; follow: LetterheadFile | null },
    actor: string,
  ): Promise<void> {
    const dir = letterheadDir(this.config.paths.data);
    for (const page of ['first', 'follow'] as const) {
      const file = page === 'first' ? source.first : source.follow;
      const slot = page === 'first' ? 'letterhead-first' : 'letterhead-follow';
      if (file) {
        const bytes = file.kind === 'pdf' ? file.bytes : Buffer.from(file.svg, 'utf8');
        await saveLetterhead(dir, slot, bytes);
      } else {
        await removeLetterhead(dir, slot);
      }
    }
    void actor;
  }

  async file(
    kind: DocumentTemplateKind,
    page: 'first' | 'follow',
  ): Promise<{ filename: string; kind: LetterheadKind; bytes: Buffer }> {
    const stored = await readLetterheadFile(this.dir(), documentLetterheadSlot(kind, page));
    if (!stored) throw new NotFoundException('Es liegt kein Briefpapier vor.');
    return { filename: stored.filename, kind: stored.kind, bytes: stored.bytes };
  }

  private dir(): string {
    return documentLetterheadDir(this.config.paths.data);
  }

  private async current(): Promise<DocumentLetterheadView> {
    const kinds: DocumentLetterheadKindView[] = [];
    const stored = await listLetterheads(
      this.dir(),
      DOCUMENT_TEMPLATE_KIND_KEYS.flatMap((kind) => [
        documentLetterheadSlot(kind, 'first'),
        documentLetterheadSlot(kind, 'follow'),
      ]),
    );
    for (const kind of DOCUMENT_TEMPLATE_KIND_KEYS) {
      const row = await this.ensureRow(kind);
      const first = stored.find((entry) => entry.slot === documentLetterheadSlot(kind, 'first'));
      const follow = stored.find((entry) => entry.slot === documentLetterheadSlot(kind, 'follow'));
      kinds.push({
        ...layoutFromRow(row),
        letterheadFirst: first?.kind ?? null,
        letterheadFollow: follow?.kind ?? null,
        letterheadFirstVersion: first?.version ?? null,
        letterheadFollowVersion: follow?.version ?? null,
      });
    }
    return { kinds };
  }

  private async ensureRow(kind: DocumentTemplateKind) {
    const existing = await this.prisma.documentLetterhead.findUnique({ where: { kind } });
    if (existing) return existing;
    const layout = defaultDocumentLetterhead(kind);
    return this.prisma.documentLetterhead.create({
      data: { kind, ...layoutData(layout) },
    });
  }
}

function layoutFromRow(row: {
  kind: string;
  pageSize: string;
  customWidthMm: Prisma.Decimal | null;
  customHeightMm: Prisma.Decimal | null;
}): DocumentLetterheadLayout {
  const kind = isDocumentTemplateKind(row.kind) ? row.kind : 'letter';
  const fallback = defaultDocumentLetterhead(kind);
  const pageSize = isDocumentPageSize(row.pageSize) ? row.pageSize : fallback.pageSize;
  return {
    kind,
    pageSize,
    customWidthMm: row.customWidthMm == null ? null : Number(row.customWidthMm),
    customHeightMm: row.customHeightMm == null ? null : Number(row.customHeightMm),
  };
}

function layoutData(layout: DocumentLetterheadLayout) {
  return {
    pageSize: layout.pageSize,
    customWidthMm: layout.customWidthMm == null ? null : layout.customWidthMm.toFixed(2),
    customHeightMm: layout.customHeightMm == null ? null : layout.customHeightMm.toFixed(2),
  };
}

function layoutJson(layout: DocumentLetterheadLayout): Prisma.InputJsonObject {
  return { ...layout };
}

function sameLayout(left: DocumentLetterheadLayout, right: DocumentLetterheadLayout): boolean {
  return (
    left.pageSize === right.pageSize &&
    left.customWidthMm === right.customWidthMm &&
    left.customHeightMm === right.customHeightMm
  );
}
