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
import { LETTERHEAD_BYTE_LIMIT, type InvoiceLayoutView } from '@hp/shared';
import type { Request } from 'express';
import multer from 'multer';
import { actorFrom } from '../audit/actor';
import { parseDto } from '../http/parse-dto';
import { requireAdministrator } from '../users/access';
import { InvoiceLayoutDto } from './dto/invoice-layout.dto';
import { InvoiceLayoutService } from './invoice-layout.service';
import { LetterheadUploadFilter } from './letterhead-upload.filter';
import { parseLetterheadSlot } from './letterhead-store';

@Controller()
@UseFilters(LetterheadUploadFilter)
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
    return this.layouts.save(parsed, actorFrom(request));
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
    @Req() request: Request,
  ) {
    requireAdministrator(request);
    const parsed = parseLetterheadSlot(slot);
    if (!parsed) throw new BadRequestException('Die Seite des Briefbogens ist ungültig.');
    if (!file?.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Eine Datei ist erforderlich.');
    }
    return this.layouts.upload(parsed, file.buffer, actorFrom(request));
  }

  @Delete('admin/invoice-layout/letterhead/:slot')
  remove(@Param('slot') slot: string, @Req() request: Request) {
    requireAdministrator(request);
    const parsed = parseLetterheadSlot(slot);
    if (!parsed) throw new BadRequestException('Die Seite des Briefbogens ist ungültig.');
    return this.layouts.remove(parsed, actorFrom(request));
  }
}
