import {
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  DEFAULT_INVOICE_LAYOUT,
  isInvoicePageSize,
  layoutError,
  reusesFirstLetterhead,
  roundLayout,
  withFollowBelowHeader,
  type AppConfig,
  type InvoiceLayout,
  type InvoiceLayoutView,
  type LetterheadKind,
  type LetterheadPageChoice,
} from '@hp/shared';
import { Prisma } from '@prisma/client';
import { APP_CONFIG } from '../config/app-config';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import { FontsService } from './fonts.service';
import {
  classifyLetterhead,
  letterheadDir,
  listLetterheads,
  readLetterhead,
  readLetterheadFile,
  removeLetterhead,
  prepareLetterheadUpload,
  saveLetterheadUploads,
  type LetterheadFile,
  type LetterheadSlot,
} from './letterhead-store';

const ENTITY = 'invoice_layout';

type LayoutRow = {
  pageSize: string;
  addressXMm: Prisma.Decimal;
  addressYMm: Prisma.Decimal;
  addressWidthMm: Prisma.Decimal;
  addressHeightMm: Prisma.Decimal;
  metaRightMm: Prisma.Decimal;
  metaYMm: Prisma.Decimal;
  contentTopFirstMm: Prisma.Decimal;
  contentTopFollowMm: Prisma.Decimal;
  bottomGapFirstMm: Prisma.Decimal;
  bottomGapFollowMm: Prisma.Decimal;
  pageNumberXMm: Prisma.Decimal;
  pageNumberYMm: Prisma.Decimal;
  qrSizeMm: Prisma.Decimal;
  contentRightMm: Prisma.Decimal;
  rowPaddingMm: Prisma.Decimal;
};

@Injectable()
export class InvoiceLayoutService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(FontsService) private readonly fonts: FontsService,
  ) {}

  read(): Promise<InvoiceLayoutView> {
    return withDatabase(() => this.current());
  }

  layout(readOnly = false): Promise<InvoiceLayout> {
    return withDatabase(async () => {
      if (readOnly) {
        const stored = await this.prisma.invoiceLayout.findUnique({ where: { singleton: 1 } });
        return this.effective(stored);
      }
      return this.effective(await this.ensureRow());
    });
  }

  letterheads(): Promise<{ first: LetterheadFile | null; follow: LetterheadFile | null }> {
    const dir = this.dir();
    return Promise.all([
      readLetterhead(dir, 'letterhead-first'),
      readLetterhead(dir, 'letterhead-follow'),
    ]).then(([first, follow]) => ({ first, follow }));
  }

  save(input: InvoiceLayout, actor: string): Promise<InvoiceLayoutView> {
    const layout = roundLayout(input);
    const problem = layoutError(layout);
    if (problem) throw new UnprocessableEntityException(problem);
    return withDatabase(async () => {
      const beforeRow = await this.ensureRow();
      const before = await this.effective(beforeRow);
      if (sameLayout(before, layout)) {
        if (!beforeRow.measuresSaved) {
          await this.prisma.invoiceLayout.update({
            where: { singleton: 1 },
            data: { ...layoutData(layout), measuresSaved: true },
          });
        }
        return this.current();
      }
      await this.prisma.$transaction(async (tx) => {
        await tx.invoiceLayout.update({
          where: { singleton: 1 },
          data: { ...layoutData(layout), measuresSaved: true },
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: ENTITY,
            entityId: '1',
            before: layoutJson(before),
            after: layoutJson(layout),
          },
        });
      });
      return this.current();
    });
  }

  async upload(
    slot: LetterheadSlot,
    bytes: Buffer,
    actor: string,
    choice: LetterheadPageChoice = 'first',
  ): Promise<InvoiceLayoutView> {
    const dir = this.dir();
    const entries = await prepareLetterheadUpload(
      bytes,
      { selected: slot, first: 'letterhead-first', follow: 'letterhead-follow' },
      choice,
    ).catch((error: unknown) => {
      const message =
        error instanceof Error ? error.message : 'Nur SVG oder PDF, höchstens 8 MB, ohne Skript.';
      throw new UnprocessableEntityException(message);
    });
    const events: Prisma.AuditEventCreateManyInput[] = [];
    for (const entry of entries) {
      const previous = await readLetterheadFile(dir, entry.slot);
      events.push({
        actor,
        at: new Date(),
        entityType: ENTITY,
        entityId: '1',
        before: { slot: entry.slot, kind: previous?.kind ?? null },
        after: { slot: entry.slot, kind: classifyLetterhead(entry.bytes) },
      });
    }
    await saveLetterheadUploads(dir, entries, () =>
      withDatabase(() => this.prisma.auditEvent.createMany({ data: events })),
    );
    return this.current();
  }

  async remove(slot: LetterheadSlot, actor: string): Promise<InvoiceLayoutView> {
    const dir = this.dir();
    const previous = await readLetterheadFile(dir, slot);
    if (!previous) return this.current();
    await removeLetterhead(dir, slot);
    await withDatabase(() =>
      this.prisma.auditEvent.create({
        data: {
          actor,
          at: new Date(),
          entityType: ENTITY,
          entityId: '1',
          before: { slot, kind: previous.kind },
          after: { slot, kind: null },
        },
      }),
    );
    return this.current();
  }

  addFont(bytes: Buffer, originalName: string, actor: string): Promise<InvoiceLayoutView> {
    return this.fonts.add(bytes, originalName, actor).then(() => this.read());
  }

  removeFont(fontId: number, actor: string): Promise<InvoiceLayoutView> {
    return this.fonts.remove(fontId, actor).then(() => this.read());
  }

  selectFont(fontId: number | null, actor: string): Promise<InvoiceLayoutView> {
    return withDatabase(() => this.fonts.select(fontId, actor)).then(() => this.read());
  }

  fontFile(fontId: number) {
    return this.fonts.file(fontId);
  }

  async file(slot: LetterheadSlot): Promise<{
    filename: string;
    kind: LetterheadKind;
    bytes: Buffer;
  }> {
    const stored = await readLetterheadFile(this.dir(), slot);
    if (!stored) throw new NotFoundException('Es liegt kein Briefbogen vor.');
    return { filename: stored.filename, kind: stored.kind, bytes: stored.bytes };
  }

  private dir(): string {
    return letterheadDir(this.config.paths.data);
  }

  private async current(): Promise<InvoiceLayoutView> {
    const [row, practice, stored, fonts, fontId] = await Promise.all([
      this.ensureRow(),
      this.prisma.practice.findFirst({ orderBy: { id: 'asc' } }),
      listLetterheads(this.dir()),
      this.fonts.list(),
      this.fonts.selectedFontId(),
    ]);
    const first = stored.find((entry) => entry.slot === 'letterhead-first') ?? null;
    const follow = stored.find((entry) => entry.slot === 'letterhead-follow') ?? null;
    return {
      layout: effectiveLayout(row, reusesFirstLetterhead(first, follow)),
      letterheadFirst: first?.kind ?? null,
      letterheadFollow: follow?.kind ?? null,
      letterheadFirstVersion: first?.version ?? null,
      letterheadFollowVersion: follow?.version ?? null,
      fontId,
      fonts,
      practice: {
        name: practice?.name ?? 'Praxis',
        street: practice?.street ?? '',
        postalCode: practice?.postalCode ?? '',
        city: practice?.city ?? '',
        email: practice?.email ?? '',
        phone: practice?.phone ?? '',
      },
    };
  }

  private async effective(row: (LayoutRow & { measuresSaved: boolean }) | null) {
    if (row?.measuresSaved) return layoutFromRow(row);
    const stored = await listLetterheads(this.dir());
    const has = (slot: LetterheadSlot) => stored.find((entry) => entry.slot === slot);
    const reused = reusesFirstLetterhead(has('letterhead-first'), has('letterhead-follow'));
    return row
      ? effectiveLayout(row, reused)
      : withFollowBelowHeader({ ...DEFAULT_INVOICE_LAYOUT }, reused);
  }

  private async ensureRow() {
    const existing = await this.prisma.invoiceLayout.findUnique({ where: { singleton: 1 } });
    if (existing) return existing;
    return this.prisma.invoiceLayout.create({
      data: { singleton: 1, ...layoutData(DEFAULT_INVOICE_LAYOUT), measuresSaved: false },
    });
  }
}

/** Solange keine Maße gespeichert sind, richtet sich die Voreinstellung nach dem Briefpapier. */
function effectiveLayout(
  row: LayoutRow & { measuresSaved: boolean },
  reused: boolean,
): InvoiceLayout {
  const layout = layoutFromRow(row);
  return row.measuresSaved ? layout : withFollowBelowHeader(layout, reused);
}

export function layoutFromRow(row: LayoutRow): InvoiceLayout {
  return {
    pageSize: isInvoicePageSize(row.pageSize) ? row.pageSize : 'a4',
    addressXMm: Number(row.addressXMm),
    addressYMm: Number(row.addressYMm),
    addressWidthMm: Number(row.addressWidthMm),
    addressHeightMm: Number(row.addressHeightMm),
    metaRightMm: Number(row.metaRightMm),
    metaYMm: Number(row.metaYMm),
    contentTopFirstMm: Number(row.contentTopFirstMm),
    contentTopFollowMm: Number(row.contentTopFollowMm),
    bottomGapFirstMm: Number(row.bottomGapFirstMm),
    bottomGapFollowMm: Number(row.bottomGapFollowMm),
    pageNumberXMm: Number(row.pageNumberXMm),
    pageNumberYMm: Number(row.pageNumberYMm),
    qrSizeMm: Number(row.qrSizeMm),
    contentRightMm: Number(row.contentRightMm),
    rowPaddingMm: Number(row.rowPaddingMm),
  };
}

function layoutData(layout: InvoiceLayout) {
  return {
    pageSize: layout.pageSize,
    addressXMm: layout.addressXMm.toFixed(2),
    addressYMm: layout.addressYMm.toFixed(2),
    addressWidthMm: layout.addressWidthMm.toFixed(2),
    addressHeightMm: layout.addressHeightMm.toFixed(2),
    metaRightMm: layout.metaRightMm.toFixed(2),
    metaYMm: layout.metaYMm.toFixed(2),
    contentTopFirstMm: layout.contentTopFirstMm.toFixed(2),
    contentTopFollowMm: layout.contentTopFollowMm.toFixed(2),
    bottomGapFirstMm: layout.bottomGapFirstMm.toFixed(2),
    bottomGapFollowMm: layout.bottomGapFollowMm.toFixed(2),
    pageNumberXMm: layout.pageNumberXMm.toFixed(2),
    pageNumberYMm: layout.pageNumberYMm.toFixed(2),
    qrSizeMm: layout.qrSizeMm.toFixed(2),
    contentRightMm: layout.contentRightMm.toFixed(2),
    rowPaddingMm: layout.rowPaddingMm.toFixed(2),
  };
}

function layoutJson(layout: InvoiceLayout): Prisma.InputJsonObject {
  return { ...layout };
}

function sameLayout(left: InvoiceLayout, right: InvoiceLayout): boolean {
  return (Object.keys(left) as Array<keyof InvoiceLayout>).every((key) => left[key] === right[key]);
}
