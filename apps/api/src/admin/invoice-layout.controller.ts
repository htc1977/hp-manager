import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Inject,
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
import { FONT_BYTE_LIMIT, LETTERHEAD_BYTE_LIMIT, type InvoiceLayoutView } from '@hp/shared';
import type { Request } from 'express';
import multer from 'multer';
import { actorFrom } from '../audit/actor';
import { parseDto } from '../http/parse-dto';
import { requireAdministrator } from '../users/access';
import { InvoiceFontDto } from './dto/invoice-font.dto';
import { InvoiceLayoutDto } from './dto/invoice-layout.dto';
import { InvoiceLayoutService } from './invoice-layout.service';
import { LayoutUploadFilter } from './layout-upload.filter';
import { parseLetterheadPageChoice, parseLetterheadSlot } from './letterhead-store';

@Controller()
@UseFilters(LayoutUploadFilter)
export class InvoiceLayoutController {
  constructor(@Inject(InvoiceLayoutService) private readonly layouts: InvoiceLayoutService) {}

  @Get('admin/invoice-layout')
  read(@Req() request: Request): Promise<InvoiceLayoutView> {
    requireAdministrator(request);
    return this.layouts.read();
  }

  @Put('admin/invoice-layout')
  async save(@Body() body: unknown, @Req() request: Request): Promise<InvoiceLayoutView> {
    requireAdministrator(request);
    const parsed = await parseDto(InvoiceLayoutDto, body);
    return this.layouts.save(
      {
        pageSize: parsed.pageSize,
        addressXMm: parsed.addressXMm,
        addressYMm: parsed.addressYMm,
        addressWidthMm: parsed.addressWidthMm,
        addressHeightMm: parsed.addressHeightMm,
        metaRightMm: parsed.metaRightMm,
        metaYMm: parsed.metaYMm,
        contentTopFirstMm: parsed.contentTopFirstMm,
        contentTopFollowMm: parsed.contentTopFollowMm,
        bottomGapFirstMm: parsed.bottomGapFirstMm,
        bottomGapFollowMm: parsed.bottomGapFollowMm,
        pageNumberXMm: parsed.pageNumberXMm,
        pageNumberYMm: parsed.pageNumberYMm,
        qrSizeMm: parsed.qrSizeMm,
        contentRightMm: parsed.contentRightMm,
        rowPaddingMm: parsed.rowPaddingMm,
      },
      actorFrom(request),
    );
  }

  @Post('admin/invoice-layout/fonts')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: multer.memoryStorage(),
      limits: { fileSize: FONT_BYTE_LIMIT },
    }),
  )
  uploadFont(
    @UploadedFile() file: { buffer?: Buffer; originalname?: string } | undefined,
    @Req() request: Request,
  ) {
    requireAdministrator(request);
    if (!file?.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Eine Datei ist erforderlich.');
    }
    return this.layouts.addFont(
      file.buffer,
      file.originalname ?? 'Schrift.ttf',
      actorFrom(request),
    );
  }

  @Get('admin/invoice-layout/fonts/:id')
  @Header('Cache-Control', 'no-cache')
  async fontFile(@Param('id') id: string, @Req() request: Request) {
    requireAdministrator(request);
    const fontId = Number(id);
    if (!Number.isInteger(fontId) || fontId < 1) {
      throw new BadRequestException('Die Schrift-Id ist ungültig.');
    }
    const file = await this.layouts.fontFile(fontId);
    return new StreamableFile(file.bytes, {
      type: 'font/ttf',
      disposition: `inline; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
    });
  }

  @Delete('admin/invoice-layout/fonts/:id')
  removeFont(@Param('id') id: string, @Req() request: Request) {
    requireAdministrator(request);
    const fontId = Number(id);
    if (!Number.isInteger(fontId) || fontId < 1) {
      throw new BadRequestException('Die Schrift-Id ist ungültig.');
    }
    return this.layouts.removeFont(fontId, actorFrom(request));
  }

  @Put('admin/invoice-layout/font')
  async selectFont(@Body() body: unknown, @Req() request: Request) {
    requireAdministrator(request);
    const parsed = await parseDto(InvoiceFontDto, body);
    return this.layouts.selectFont(parsed.fontId, actorFrom(request));
  }

  @Get('admin/invoice-layout/letterhead/:slot')
  @Header('Cache-Control', 'no-cache')
  async letterhead(@Param('slot') slot: string, @Req() request: Request) {
    requireAdministrator(request);
    const parsed = parseLetterheadSlot(slot);
    if (!parsed) throw new BadRequestException('Die Seite des Briefbogens ist ungültig.');
    const file = await this.layouts.file(parsed);
    const type = file.kind === 'pdf' ? 'application/pdf' : 'image/svg+xml';
    return new StreamableFile(file.bytes, {
      type,
      disposition: `inline; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
    });
  }

  @Post('admin/invoice-layout/letterhead/:slot')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: multer.memoryStorage(),
      limits: { fileSize: LETTERHEAD_BYTE_LIMIT },
    }),
  )
  upload(
    @Param('slot') slot: string,
    @UploadedFile() file: { buffer?: Buffer } | undefined,
    @Body('pages') pages: unknown,
    @Req() request: Request,
  ) {
    requireAdministrator(request);
    const parsed = parseLetterheadSlot(slot);
    if (!parsed) throw new BadRequestException('Die Seite des Briefbogens ist ungültig.');
    if (!file?.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Eine Datei ist erforderlich.');
    }
    const choice = parseLetterheadPageChoice(pages);
    if (!choice) throw new BadRequestException('Die Auswahl der PDF-Seiten ist ungültig.');
    return this.layouts.upload(parsed, file.buffer, actorFrom(request), choice);
  }

  @Delete('admin/invoice-layout/letterhead/:slot')
  remove(@Param('slot') slot: string, @Req() request: Request) {
    requireAdministrator(request);
    const parsed = parseLetterheadSlot(slot);
    if (!parsed) throw new BadRequestException('Die Seite des Briefbogens ist ungültig.');
    return this.layouts.remove(parsed, actorFrom(request));
  }
}
