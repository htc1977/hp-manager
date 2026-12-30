import { Inject, Injectable, UnprocessableEntityException } from '@nestjs/common';
import {
  DEFAULT_APP_TITLE,
  DEFAULT_BRANDING_COLORS,
  brandingColorError,
  type AppConfig,
  type BrandingColors,
  type BrandingSettings,
  type PublicBranding,
} from '@hp/shared';
import { Prisma } from '@prisma/client';
import { APP_CONFIG } from '../config/app-config';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import {
  readIconInfo,
  readPublicIcon,
  removeAppIcon,
  removeGeneratedIcons,
  writeAppIcon,
  writeIconsFromLogo,
  type IconInfo,
  type PublicIcon,
} from './app-icon';
import {
  brandingDir,
  detectLogo,
  readStoredLogo,
  removeStoredLogo,
  writeStoredLogo,
  type StoredLogo,
} from './branding-logo';
import { logoPng } from './logo-png';

const ENTITY = 'app_setting';

@Injectable()
export class BrandingService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  get(): Promise<BrandingSettings> {
    return withDatabase(() => this.current());
  }

  async publicBranding(): Promise<PublicBranding> {
    const [title, logo, practice, colors] = await Promise.all([
      this.appTitle(),
      readStoredLogo(this.dir()),
      this.publicPractice(),
      this.colors(),
    ]);
    return {
      appTitle: title,
      logoPresent: logo !== null,
      logoVersion: logo?.version ?? null,
      colors,
      ...practice,
    };
  }

  private publicPractice(): Promise<{
    practiceName: string;
    practiceStreet: string;
    practicePostalCode: string;
    practiceCity: string;
    practiceEmail: string;
    practicePhone: string;
  }> {
    return withDatabase(async () => {
      const row = await this.prisma.practice.findFirst({ orderBy: { id: 'asc' } });
      return {
        practiceName: row?.name ?? '',
        practiceStreet: row?.street ?? '',
        practicePostalCode: row?.postalCode ?? '',
        practiceCity: row?.city ?? '',
        practiceEmail: row?.email ?? '',
        practicePhone: row?.phone ?? '',
      };
    });
  }

  async iconInfo(): Promise<{
    present: boolean;
    version: string | null;
    kind: IconInfo['kind'] | null;
  }> {
    const icon = await readIconInfo(this.dir());
    return { present: icon !== null, version: icon?.version ?? null, kind: icon?.kind ?? null };
  }

  publicIcon(name: string): Promise<PublicIcon> {
    return readPublicIcon(this.dir(), name);
  }

  readLogo(): Promise<StoredLogo | null> {
    return readStoredLogo(this.dir());
  }

  invoiceLogoPng(): Promise<Buffer | null> {
    return logoPng(this.dir());
  }

  saveColors(colors: BrandingColors, actor: string): Promise<BrandingSettings> {
    const problem = brandingColorError(colors);
    if (problem) throw new UnprocessableEntityException(problem);
    const next = normalizeColors(colors);
    return withDatabase(async () => {
      const before = await this.colors();
      if (sameColors(before, next)) return this.current();
      await this.prisma.$transaction(async (tx) => {
        await tx.appSetting.upsert({
          where: { singleton: 1 },
          update: colorColumns(next),
          create: { singleton: 1, ...colorColumns(next) },
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: ENTITY,
            entityId: '1',
            before,
            after: next,
          },
        });
      });
      return this.current();
    });
  }

  saveTitle(appTitle: string, actor: string): Promise<BrandingSettings> {
    const title = appTitle.trim();
    if (title.length === 0) {
      throw new UnprocessableEntityException('Der Anwendungsname fehlt.');
    }
    return withDatabase(async () => {
      const before = await this.prisma.appSetting.findUnique({ where: { singleton: 1 } });
      const previous = before?.appTitle?.trim() || DEFAULT_APP_TITLE;
      if (previous === title) return this.current();
      await this.prisma.$transaction(async (tx) => {
        await tx.appSetting.upsert({
          where: { singleton: 1 },
          update: { appTitle: title },
          create: { singleton: 1, appTitle: title },
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: ENTITY,
            entityId: '1',
            before: { appTitle: previous },
            after: { appTitle: title },
          },
        });
      });
      return this.current();
    });
  }

  async uploadLogo(bytes: Buffer, actor: string): Promise<BrandingSettings> {
    if (!detectLogo(bytes)) {
      throw new UnprocessableEntityException(
        'Erlaubt sind SVG, PNG und WebP bis 1 MB. Ein SVG darf kein Skript enthalten.',
      );
    }
    const dir = this.dir();
    const previous = await readStoredLogo(dir);
    let kind: StoredLogo['kind'];
    try {
      kind = await writeStoredLogo(dir, bytes);
    } catch {
      throw new UnprocessableEntityException('Das Logo konnte nicht gespeichert werden.');
    }
    const icon = await readIconInfo(dir);
    if (!icon || icon.fromLogo) {
      try {
        await writeIconsFromLogo(dir, bytes, kind);
      } catch {
        throw new UnprocessableEntityException(
          'Die Icons konnten nicht aus dem Logo erzeugt werden.',
        );
      }
    }
    await this.audit(actor, { logo: previous?.kind ?? null }, { logo: kind });
    return this.get();
  }

  async removeLogo(actor: string): Promise<BrandingSettings> {
    const dir = this.dir();
    const previous = await readStoredLogo(dir);
    if (previous && (await removeStoredLogo(dir))) {
      const icon = await readIconInfo(dir);
      if (icon?.fromLogo) await removeGeneratedIcons(dir);
      await this.audit(actor, { logo: previous.kind }, { logo: null });
    }
    return this.get();
  }

  async uploadIcon(bytes: Buffer, actor: string): Promise<BrandingSettings> {
    const dir = this.dir();
    const previous = await readIconInfo(dir);
    let kind: IconInfo['kind'];
    try {
      kind = await writeAppIcon(dir, bytes);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      throw new UnprocessableEntityException(
        message.startsWith('Das Icon') || message.startsWith('Erlaubt sind')
          ? message
          : 'Das Icon konnte nicht gespeichert werden.',
      );
    }
    await this.audit(actor, { icon: previous?.kind ?? null }, { icon: kind });
    return this.get();
  }

  async removeIcon(actor: string): Promise<BrandingSettings> {
    const dir = this.dir();
    const previous = await readIconInfo(dir);
    if (previous && !previous.fromLogo && (await removeAppIcon(dir))) {
      const logo = await readStoredLogo(dir);
      if (logo) {
        try {
          await writeIconsFromLogo(dir, logo.bytes, logo.kind);
        } catch {
          await removeGeneratedIcons(dir);
        }
      }
      await this.audit(actor, { icon: previous.kind }, { icon: null });
    }
    return this.get();
  }

  private dir(): string {
    return brandingDir(this.config.paths.data);
  }

  private async current(): Promise<BrandingSettings> {
    const [title, logo, icon, colors] = await Promise.all([
      this.appTitle(),
      readStoredLogo(this.dir()),
      readIconInfo(this.dir()),
      this.colors(),
    ]);
    return {
      appTitle: title,
      logoPresent: logo !== null,
      logoVersion: logo?.version ?? null,
      iconPresent: icon !== null,
      iconVersion: icon?.version ?? null,
      iconKind: icon?.kind ?? null,
      iconFromLogo: icon?.fromLogo ?? false,
      colors,
    };
  }

  private async colors(): Promise<BrandingColors> {
    try {
      const row = await this.prisma.appSetting.findUnique({ where: { singleton: 1 } });
      if (!row) return { ...DEFAULT_BRANDING_COLORS };
      return {
        paper: row.colorPaper,
        card: row.colorCard,
        ink: row.colorInk,
        accent: row.colorAccent,
        line: row.colorLine,
        chartRevenue: row.colorChartRevenue,
        chartUtil: row.colorChartUtil,
        chartTreatment: row.colorChartTreatment,
        weekEvent: row.colorWeekEvent,
        weekExternal: row.colorWeekExternal,
        danger: row.colorDanger,
        input: row.colorInput,
        secondary: row.colorSecondary,
      };
    } catch {
      return { ...DEFAULT_BRANDING_COLORS };
    }
  }

  private async appTitle(): Promise<string> {
    try {
      const row = await this.prisma.appSetting.findUnique({ where: { singleton: 1 } });
      return row?.appTitle?.trim() || DEFAULT_APP_TITLE;
    } catch {
      return DEFAULT_APP_TITLE;
    }
  }

  private audit(
    actor: string,
    before: Prisma.InputJsonObject,
    after: Prisma.InputJsonObject,
  ): Promise<void> {
    return withDatabase(() =>
      this.prisma.auditEvent.create({
        data: {
          actor,
          at: new Date(),
          entityType: ENTITY,
          entityId: '1',
          before,
          after,
        },
      }),
    ).then(() => undefined);
  }
}

function normalizeColors(colors: BrandingColors): BrandingColors {
  return {
    paper: colors.paper.trim().toLowerCase(),
    card: colors.card.trim().toLowerCase(),
    ink: colors.ink.trim().toLowerCase(),
    accent: colors.accent.trim().toLowerCase(),
    line: colors.line.trim().toLowerCase(),
    chartRevenue: colors.chartRevenue.trim().toLowerCase(),
    chartUtil: colors.chartUtil.trim().toLowerCase(),
    chartTreatment: colors.chartTreatment.trim().toLowerCase(),
    weekEvent: colors.weekEvent.trim().toLowerCase(),
    weekExternal: colors.weekExternal.trim().toLowerCase(),
    danger: colors.danger.trim().toLowerCase(),
    input: colors.input.trim().toLowerCase(),
    secondary: colors.secondary.trim().toLowerCase(),
  };
}

function colorColumns(colors: BrandingColors) {
  return {
    colorPaper: colors.paper,
    colorCard: colors.card,
    colorInk: colors.ink,
    colorAccent: colors.accent,
    colorLine: colors.line,
    colorChartRevenue: colors.chartRevenue,
    colorChartUtil: colors.chartUtil,
    colorChartTreatment: colors.chartTreatment,
    colorWeekEvent: colors.weekEvent,
    colorWeekExternal: colors.weekExternal,
    colorDanger: colors.danger,
    colorInput: colors.input,
    colorSecondary: colors.secondary,
  };
}

function sameColors(left: BrandingColors, right: BrandingColors): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}
