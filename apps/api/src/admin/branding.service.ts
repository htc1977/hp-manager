import { Inject, Injectable, UnprocessableEntityException } from '@nestjs/common';
import {
  DEFAULT_APP_TITLE,
  type AppConfig,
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
    const [title, logo, practice] = await Promise.all([
      this.appTitle(),
      readStoredLogo(this.dir()),
      this.publicPractice(),
    ]);
    return {
      appTitle: title,
      logoPresent: logo !== null,
      logoVersion: logo?.version ?? null,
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
    const [title, logo, icon] = await Promise.all([
      this.appTitle(),
      readStoredLogo(this.dir()),
      readIconInfo(this.dir()),
    ]);
    return {
      appTitle: title,
      logoPresent: logo !== null,
      logoVersion: logo?.version ?? null,
      iconPresent: icon !== null,
      iconVersion: icon?.version ?? null,
      iconKind: icon?.kind ?? null,
      iconFromLogo: icon?.fromLogo ?? false,
    };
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
