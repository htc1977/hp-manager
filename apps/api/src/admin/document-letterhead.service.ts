import {
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  DOCUMENT_BLOCK_KEYS,
  DOCUMENT_SPACING_KEYS,
  DOCUMENT_TEMPLATE_KIND_KEYS,
  convertLegacyDocumentLayout,
  defaultDocumentLayout,
  defaultDocumentLetterhead,
  documentLayoutOf,
  documentLetterheadError,
  documentPageSizeMm,
  fitDocumentBlocks,
  isDocumentPageSize,
  isDocumentRecipientBlock,
  isDocumentTemplateKind,
  pickBlocks,
  pickSpacing,
  pickSwitches,
  reusesFirstLetterhead,
  roundDocumentLetterhead,
  sanitizeHiddenBlocks,
  spacingOf,
  type AppConfig,
  type DocumentLayout,
  type DocumentLetterheadKindView,
  type DocumentLetterheadLayout,
  type DocumentLetterheadView,
  type DocumentTemplateKind,
  type LetterheadKind,
  type LetterheadPageChoice,
} from '@hp/shared';
import { Prisma, type DocumentLetterhead } from '@prisma/client';
import { APP_CONFIG } from '../config/app-config';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import {
  classifyLetterhead,
  documentLetterheadDir,
  documentLetterheadSlot,
  letterheadDir,
  listLetterheads,
  readLetterhead,
  readLetterheadFile,
  removeLetterhead,
  prepareLetterheadUpload,
  saveLetterhead,
  saveLetterheadUploads,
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

  layout(kind: DocumentTemplateKind, readOnly = false): Promise<DocumentLetterheadLayout> {
    return withDatabase(async () => {
      if (readOnly) {
        const stored = await this.prisma.documentLetterhead.findUnique({ where: { kind } });
        return this.effective(kind, stored);
      }
      return this.effective(kind, await this.ensureRow(kind));
    });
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
    input: Omit<DocumentLetterheadLayout, 'kind' | keyof DocumentLayout> & Partial<DocumentLayout>,
    actor: string,
  ): Promise<DocumentLetterheadView> {
    return withDatabase(async () => {
      const row = await this.ensureRow(kind);
      const before = await this.effective(kind, row);
      const format = {
        kind,
        pageSize: input.pageSize,
        customWidthMm: input.customWidthMm ?? null,
        customHeightMm: input.customHeightMm ?? null,
      };
      const page = documentPageSizeMm(format);
      const spacingProvided = DOCUMENT_SPACING_KEYS.some((key) => input[key] != null);
      const blocksProvided = (Object.keys(pickBlocks(before)) as Array<keyof DocumentLayout>).some(
        (key) => input[key] != null,
      );
      const pageChanged =
        format.pageSize !== before.pageSize ||
        format.customWidthMm !== before.customWidthMm ||
        format.customHeightMm !== before.customHeightMm;
      const reused = await this.reused(kind);
      const previousDefault = defaultDocumentLayout(
        kind,
        documentPageSizeMm(before),
        undefined,
        reused,
      );
      const stillDefault = sameLayout(before, { ...before, ...previousDefault });
      let merged: DocumentLayout = { ...pickSpacing(before), ...pickBlocks(before) };
      if (!spacingProvided && !blocksProvided && pageChanged && stillDefault) {
        merged = defaultDocumentLayout(kind, page, undefined, reused);
      } else {
        for (const key of Object.keys(merged) as Array<keyof DocumentLayout>) {
          const value = input[key];
          if (value != null) Object.assign(merged, { [key]: value });
        }
        if (
          pageChanged &&
          !blocksProvided &&
          documentLetterheadError({ ...format, ...merged }) !== null
        ) {
          merged = fitDocumentBlocks(pickSpacing(merged), pickSwitches(merged), page);
        }
      }
      const layout = roundDocumentLetterhead({
        ...format,
        ...sanitizeHiddenBlocks(merged, page),
      });
      const problem = documentLetterheadError(layout);
      if (problem) throw new UnprocessableEntityException(problem);
      if (sameLayout(before, layout)) {
        if (!row.measuresSaved) {
          await this.prisma.documentLetterhead.update({
            where: { kind },
            data: { ...layoutData(layout), measuresSaved: true },
          });
        }
        return this.current();
      }
      await this.prisma.$transaction(async (tx) => {
        await tx.documentLetterhead.update({
          where: { kind },
          data: { ...layoutData(layout), measuresSaved: true },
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
    choice: LetterheadPageChoice = 'first',
  ): Promise<DocumentLetterheadView> {
    const dir = this.dir();
    const first = documentLetterheadSlot(kind, 'first');
    const follow = documentLetterheadSlot(kind, 'follow');
    const entries = await prepareLetterheadUpload(
      bytes,
      { selected: documentLetterheadSlot(kind, page), first, follow },
      choice,
    ).catch((error: unknown) => {
      const message =
        error instanceof Error ? error.message : 'Nur SVG oder PDF, höchstens 8 MB, ohne Skript.';
      throw new UnprocessableEntityException(message);
    });
    const events: Prisma.AuditEventCreateManyInput[] = [];
    for (const entry of entries) {
      const previous = await readLetterheadFile(dir, entry.slot);
      const slot = entry.slot === first ? 'first' : 'follow';
      events.push({
        actor,
        at: new Date(),
        entityType: ENTITY,
        entityId: kind,
        before: { slot, kind: previous?.kind ?? null },
        after: { slot, kind: classifyLetterhead(entry.bytes) },
      });
    }
    await saveLetterheadUploads(dir, entries, () =>
      withDatabase(() => this.prisma.auditEvent.createMany({ data: events })),
    );
    return this.current();
  }

  /** Kopiert eine bereits hinterlegte Datei unverändert. */
  private async storeCopy(
    kind: DocumentTemplateKind,
    page: 'first' | 'follow',
    bytes: Buffer,
    actor: string,
  ): Promise<void> {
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
          await this.storeCopy(other, page, bytes, actor);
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
      if (first) await this.storeCopy(kind, 'first', first.bytes, actor);
      else await this.remove(kind, 'first', actor);
      if (follow) await this.storeCopy(kind, 'follow', follow.bytes, actor);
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
        ...effectiveLayout(kind, row, reusesFirstLetterhead(first, follow)),
        letterheadFirst: first?.kind ?? null,
        letterheadFollow: follow?.kind ?? null,
        letterheadFirstVersion: first?.version ?? null,
        letterheadFollowVersion: follow?.version ?? null,
      });
    }
    return { kinds };
  }

  private async reused(kind: DocumentTemplateKind): Promise<boolean> {
    const stored = await listLetterheads(this.dir(), [
      documentLetterheadSlot(kind, 'first'),
      documentLetterheadSlot(kind, 'follow'),
    ]);
    const has = (page: 'first' | 'follow') =>
      stored.find((entry) => entry.slot === documentLetterheadSlot(kind, page));
    return reusesFirstLetterhead(has('first'), has('follow'));
  }

  private async effective(
    kind: DocumentTemplateKind,
    row: DocumentLetterhead | null,
  ): Promise<DocumentLetterheadLayout> {
    if (row?.measuresSaved) return layoutFromRow(row);
    const reused = await this.reused(kind);
    return row ? effectiveLayout(kind, row, reused) : defaultDocumentLetterhead(kind, reused);
  }

  private async ensureRow(kind: DocumentTemplateKind) {
    const existing = await this.prisma.documentLetterhead.findUnique({ where: { kind } });
    if (existing) {
      if (existing.recipientBlock !== null) return existing;
      return this.prisma.documentLetterhead.update({
        where: { kind },
        data: layoutData(layoutFromRow(existing)),
      });
    }
    const layout = defaultDocumentLetterhead(kind);
    return this.prisma.documentLetterhead.create({
      data: { kind, ...layoutData(layout), measuresSaved: false },
    });
  }
}

/** Solange keine Maße gespeichert sind, gelten die aktuellen Voreinstellungen der Art. */
function effectiveLayout(
  kind: DocumentTemplateKind,
  row: DocumentLetterhead,
  reused: boolean,
): DocumentLetterheadLayout {
  if (row.measuresSaved) return layoutFromRow(row);
  const stored = layoutFromRow(row);
  return {
    kind,
    pageSize: stored.pageSize,
    customWidthMm: stored.customWidthMm,
    customHeightMm: stored.customHeightMm,
    ...defaultDocumentLayout(kind, documentPageSizeMm(stored), pickSwitches(stored), reused),
  };
}

function layoutFromRow(row: DocumentLetterhead): DocumentLetterheadLayout {
  const kind = isDocumentTemplateKind(row.kind) ? row.kind : 'letter';
  const fallback = defaultDocumentLetterhead(kind);
  const pageSize = isDocumentPageSize(row.pageSize) ? row.pageSize : fallback.pageSize;
  const customWidthMm = row.customWidthMm == null ? null : Number(row.customWidthMm);
  const customHeightMm = row.customHeightMm == null ? null : Number(row.customHeightMm);
  const page = documentPageSizeMm({ pageSize, customWidthMm, customHeightMm });
  const stored: Partial<DocumentLayout> = {};
  for (const key of [...DOCUMENT_SPACING_KEYS, ...DOCUMENT_BLOCK_KEYS]) {
    const value = row[key];
    if (value != null) stored[key] = Number(value);
  }
  const layout = isDocumentRecipientBlock(row.recipientBlock)
    ? documentLayoutOf(kind, page, {
        ...stored,
        recipientBlock: row.recipientBlock,
        dateEnabled: row.dateEnabled ?? undefined,
        kindEnabled: row.kindEnabled ?? undefined,
        pageNumberMode: (row.pageNumberMode ?? undefined) as DocumentLayout['pageNumberMode'],
      })
    : convertLegacyDocumentLayout(kind, page, spacingOf(stored, page));
  return { kind, pageSize, customWidthMm, customHeightMm, ...layout };
}

function layoutData(layout: DocumentLetterheadLayout) {
  const measures = Object.fromEntries(
    [...DOCUMENT_SPACING_KEYS, ...DOCUMENT_BLOCK_KEYS].map((key) => [key, layout[key].toFixed(2)]),
  );
  return {
    pageSize: layout.pageSize,
    customWidthMm: layout.customWidthMm == null ? null : layout.customWidthMm.toFixed(2),
    customHeightMm: layout.customHeightMm == null ? null : layout.customHeightMm.toFixed(2),
    ...pickSwitches(layout),
    ...measures,
  };
}

function layoutJson(layout: DocumentLetterheadLayout): Prisma.InputJsonObject {
  return { ...layout };
}

function sameLayout(left: DocumentLetterheadLayout, right: DocumentLetterheadLayout): boolean {
  return (Object.keys(left) as Array<keyof DocumentLetterheadLayout>).every(
    (key) => left[key] === right[key],
  );
}
