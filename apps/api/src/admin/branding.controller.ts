import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  Req,
  StreamableFile,
  UploadedFile,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { BrandingSettings, PublicBranding } from '@hp/shared';
import type { Request } from 'express';
import multer from 'multer';
import { actorFrom } from '../audit/actor';
import { Public } from '../auth/public.decorator';
import { parseDto } from '../http/parse-dto';
import { requireAdministrator } from '../users/access';
import { ICON_BYTE_LIMIT, appIconManifest } from './app-icon';
import { BrandingService } from './branding.service';
import { BrandingUploadFilter } from './branding-upload.filter';
import { LOGO_BYTE_LIMIT, logoMime } from './branding-logo';
import { BrandingColorsWriteDto, BrandingTitleDto } from './dto/branding.dto';

@Controller()
@UseFilters(BrandingUploadFilter)
export class BrandingController {
  constructor(@Inject(BrandingService) private readonly branding: BrandingService) {}

  @Public()
  @Get('branding')
  publicBranding(): Promise<PublicBranding> {
    return this.branding.publicBranding();
  }

  @Public()
  @Get('branding/icon-info')
  iconInfo() {
    return this.branding.iconInfo();
  }

  @Public()
  @Get('branding/icon-file/:name')
  @Header('Cache-Control', 'no-cache')
  async iconFile(@Param('name') name: string) {
    if (name === 'site.webmanifest') {
      const [info, brand] = await Promise.all([
        this.branding.iconInfo(),
        this.branding.publicBranding(),
      ]);
      if (!info.present || !info.version) {
        throw new NotFoundException('Es liegt kein eigenes Icon vor.');
      }
      return new StreamableFile(Buffer.from(appIconManifest(info.version, brand.appTitle)), {
        type: 'application/manifest+json; charset=utf-8',
        disposition: 'inline',
      });
    }
    const file = await this.branding.publicIcon(name);
    if (file.status !== 'file') throw new NotFoundException('Es liegt kein eigenes Icon vor.');
    return new StreamableFile(file.bytes, { type: file.type, disposition: 'inline' });
  }

  @Public()
  @Get('branding/logo')
  @Header('Cache-Control', 'private, max-age=3600')
  async logo() {
    const file = await this.branding.readLogo();
    if (!file) throw new NotFoundException('Es liegt kein eigenes Logo vor.');
    return new StreamableFile(file.bytes, {
      type: logoMime(file.kind),
      disposition: 'inline',
    });
  }

  @Get('admin/branding')
  read(@Req() request: Request): Promise<BrandingSettings> {
    requireAdministrator(request);
    return this.branding.get();
  }

  @Put('admin/branding')
  async saveTitle(@Body() body: unknown, @Req() request: Request): Promise<BrandingSettings> {
    requireAdministrator(request);
    const parsed = await parseDto(BrandingTitleDto, body);
    return this.branding.saveTitle(parsed.appTitle, actorFrom(request));
  }

  @Put('admin/branding/colors')
  async saveColors(@Body() body: unknown, @Req() request: Request): Promise<BrandingSettings> {
    requireAdministrator(request);
    const parsed = await parseDto(BrandingColorsWriteDto, body);
    return this.branding.saveColors(parsed.colors, actorFrom(request));
  }

  @Post('admin/branding/logo')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: multer.memoryStorage(),
      limits: { fileSize: LOGO_BYTE_LIMIT },
    }),
  )
  uploadLogo(@UploadedFile() file: { buffer?: Buffer } | undefined, @Req() request: Request) {
    requireAdministrator(request);
    if (!file?.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Eine Logodatei ist erforderlich.');
    }
    return this.branding.uploadLogo(file.buffer, actorFrom(request));
  }

  @Delete('admin/branding/logo')
  removeLogo(@Req() request: Request) {
    requireAdministrator(request);
    return this.branding.removeLogo(actorFrom(request));
  }

  @Post('admin/branding/icon')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: multer.memoryStorage(),
      limits: { fileSize: ICON_BYTE_LIMIT },
    }),
  )
  uploadIcon(@UploadedFile() file: { buffer?: Buffer } | undefined, @Req() request: Request) {
    requireAdministrator(request);
    if (!file?.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Eine Icondatei ist erforderlich.');
    }
    return this.branding.uploadIcon(file.buffer, actorFrom(request));
  }

  @Delete('admin/branding/icon')
  removeIcon(@Req() request: Request) {
    requireAdministrator(request);
    return this.branding.removeIcon(actorFrom(request));
  }
}
