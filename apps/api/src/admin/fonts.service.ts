import {
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  FONT_BYTE_LIMIT,
  fontFaces,
  fontFamilyInUse,
  type AppConfig,
  type PracticeFontInfo,
} from '@hp/shared';
import { Prisma } from '@prisma/client';
import { APP_CONFIG } from '../config/app-config';
import type { PdfFontFiles } from '../documents/pdf-fonts';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import { fontExtension, fontInfoOf, fontLabel, parseFontFace } from './font-info';
import { readFontFile, removeFontFile, saveFontFile } from './font-store';

const ENTITY = 'practice_font';

@Injectable()
export class FontsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  list(): Promise<PracticeFontInfo[]> {
    return withDatabase(() => this.current());
  }

  async add(bytes: Buffer, originalName: string, actor: string): Promise<PracticeFontInfo[]> {
    if (bytes.length === 0 || bytes.length > FONT_BYTE_LIMIT) {
      throw new UnprocessableEntityException('Die Schriftdatei ist leer oder größer als 2 MB.');
    }
    const extension = fontExtension(bytes);
    const parsed = parseFontFace(bytes);
    if (!extension || !parsed) {
      throw new UnprocessableEntityException(
        'Die Datei ist keine lesbare TrueType- oder OpenType-Schrift.',
      );
    }
    const label = fontLabel(originalName);
    return withDatabase(async () => {
      const duplicate = await this.prisma.practiceFont.findFirst({
        where: { label },
        select: { id: true },
      });
      if (duplicate) {
        throw new UnprocessableEntityException('Eine Schrift mit diesem Namen liegt schon vor.');
      }
      const created = await this.prisma.practiceFont.create({
        data: {
          label,
          family: parsed.family,
          style: parsed.style,
          weight: parsed.weight,
          filename: 'pending',
          createdAt: new Date(),
        },
      });
      const filename = `${created.id}.${extension}`;
      try {
        await saveFontFile(this.config.paths.data, filename, bytes);
        await this.prisma.practiceFont.update({ where: { id: created.id }, data: { filename } });
      } catch (error) {
        await this.prisma.practiceFont.delete({ where: { id: created.id } }).catch(() => undefined);
        const message =
          error instanceof Error ? error.message : 'Die Schrift konnte nicht gespeichert werden.';
        throw new UnprocessableEntityException(message);
      }
      await this.prisma.auditEvent.create({
        data: {
          actor,
          at: new Date(),
          entityType: ENTITY,
          entityId: String(created.id),
          before: Prisma.JsonNull,
          after: {
            id: created.id,
            label,
            family: parsed.family,
            style: parsed.style,
          },
        },
      });
      return this.current();
    });
  }

  async remove(fontId: number, actor: string): Promise<PracticeFontInfo[]> {
    return withDatabase(async () => {
      const font = await this.prisma.practiceFont.findUnique({ where: { id: fontId } });
      if (!font) throw new NotFoundException('Die Schriftart liegt nicht vor.');
      const selected = await this.selectedFontId();
      const fonts = await this.infos(selected);
      if (fontFamilyInUse(font.id, fonts, selected)) {
        throw new UnprocessableEntityException('Die Schriftart wird noch verwendet.');
      }
      await this.prisma.practiceFont.delete({ where: { id: font.id } });
      await removeFontFile(this.config.paths.data, font.filename).catch(() => undefined);
      await this.prisma.auditEvent.create({
        data: {
          actor,
          at: new Date(),
          entityType: ENTITY,
          entityId: String(font.id),
          before: { id: font.id, label: font.label, family: font.family, style: font.style },
          after: Prisma.JsonNull,
        },
      });
      return this.current();
    });
  }

  async file(fontId: number): Promise<{ filename: string; bytes: Buffer }> {
    const font = await withDatabase(() =>
      this.prisma.practiceFont.findUnique({ where: { id: fontId } }),
    );
    if (!font) throw new NotFoundException('Die Schriftart liegt nicht vor.');
    try {
      const bytes = await readFontFile(this.config.paths.data, font.filename);
      return {
        filename: `${font.label}${font.filename.endsWith('.otf') ? '.otf' : '.ttf'}`,
        bytes,
      };
    } catch {
      throw new NotFoundException('Die Schriftdatei liegt nicht vor.');
    }
  }

  /** Dateien der gewählten Familie. Ohne Auswahl bleibt die Standardschrift. */
  async selectedFiles(): Promise<PdfFontFiles | null> {
    return withDatabase(async () => {
      const selected = await this.selectedFontId();
      if (selected === null) return null;
      const fonts = await this.prisma.practiceFont.findMany();
      const info = fonts.map((font) => fontInfoOf({ ...font, inUse: false }));
      const faces = fontFaces(info, selected);
      if (faces.regularId === null) return null;
      const load = async (id: number | null) => {
        if (id === null) return null;
        const row = fonts.find((font) => font.id === id);
        if (!row) return null;
        return readFontFile(this.config.paths.data, row.filename);
      };
      const regular = await load(faces.regularId);
      if (!regular) return null;
      return {
        regular,
        bold: await load(faces.boldId),
        italic: await load(faces.italicId),
        boldItalic: await load(faces.boldItalicId),
      };
    });
  }

  async requireFont(fontId: number | null): Promise<void> {
    if (fontId === null) return;
    const font = await this.prisma.practiceFont.findUnique({
      where: { id: fontId },
      select: { id: true },
    });
    if (!font) throw new UnprocessableEntityException('Die Schriftart liegt nicht vor.');
  }

  async selectedFontId(): Promise<number | null> {
    const row = await this.prisma.invoiceSettings.findUnique({
      where: { singleton: 1 },
      select: { fontId: true },
    });
    return row?.fontId ?? null;
  }

  async select(fontId: number | null, actor: string): Promise<void> {
    await this.requireFont(fontId);
    const before = await this.selectedFontId();
    if (before === fontId) return;
    await this.prisma.invoiceSettings.upsert({
      where: { singleton: 1 },
      create: { singleton: 1, fontId },
      update: { fontId },
    });
    await this.prisma.auditEvent.create({
      data: {
        actor,
        at: new Date(),
        entityType: 'invoice_settings',
        entityId: '1',
        before: { fontId: before },
        after: { fontId },
      },
    });
  }

  private async current(): Promise<PracticeFontInfo[]> {
    const selected = await this.selectedFontId();
    const rows = await this.prisma.practiceFont.findMany({
      orderBy: [{ family: 'asc' }, { id: 'asc' }],
    });
    const plain = rows.map((row) => fontInfoOf({ ...row, inUse: false }));
    return Promise.all(
      rows.map(async (row) => {
        const bytes = await readFontFile(this.config.paths.data, row.filename).catch(() => null);
        const faceName = bytes ? (parseFontFace(bytes)?.faceName ?? '') : '';
        return {
          ...fontInfoOf({ ...row, inUse: fontFamilyInUse(row.id, plain, selected) }),
          faceName,
        };
      }),
    );
  }

  private async infos(selected: number | null): Promise<PracticeFontInfo[]> {
    const rows = await this.prisma.practiceFont.findMany({
      orderBy: [{ family: 'asc' }, { id: 'asc' }],
    });
    const plain = rows.map((row) => fontInfoOf({ ...row, inUse: false }));
    return rows.map((row) =>
      fontInfoOf({
        ...row,
        inUse: fontFamilyInUse(row.id, plain, selected),
      }),
    );
  }
}
