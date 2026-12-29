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
import {
  LETTERHEAD_BYTE_LIMIT,
  isDocumentTemplateKind,
  type DocumentLetterheadView,
} from '@hp/shared';
import type { Request } from 'express';
import multer from 'multer';
import { actorFrom } from '../audit/actor';
import { parseDto } from '../http/parse-dto';
import { requireAdministrator } from '../users/access';
import { DocumentLetterheadService } from './document-letterhead.service';
import { DocumentLetterheadDto } from './dto/document-letterhead.dto';
import { LayoutUploadFilter } from './layout-upload.filter';

@Controller()
@UseFilters(LayoutUploadFilter)
export class DocumentLetterheadController {
  constructor(
    @Inject(DocumentLetterheadService) private readonly letterheads: DocumentLetterheadService,
  ) {}

  @Get('admin/document-letterheads')
  read(@Req() request: Request): Promise<DocumentLetterheadView> {
    requireAdministrator(request);
    return this.letterheads.read();
  }

  @Post('admin/document-letterheads/invoice/copy')
  copyInvoice(@Req() request: Request): Promise<DocumentLetterheadView> {
    requireAdministrator(request);
    return this.letterheads.copyFromInvoice(actorFrom(request));
  }

  @Post('admin/document-letterheads/:kind/copy')
  copy(@Param('kind') kind: string, @Req() request: Request): Promise<DocumentLetterheadView> {
    requireAdministrator(request);
    return this.letterheads.copyToOthers(parseKind(kind), actorFrom(request));
  }

  @Put('admin/document-letterheads/:kind')
  async save(
    @Param('kind') kind: string,
    @Body() body: unknown,
    @Req() request: Request,
  ): Promise<DocumentLetterheadView> {
    requireAdministrator(request);
    const parsedKind = parseKind(kind);
    const parsed = await parseDto(DocumentLetterheadDto, body);
    return this.letterheads.save(
      parsedKind,
      {
        pageSize: parsed.pageSize,
        customWidthMm: parsed.customWidthMm ?? null,
        customHeightMm: parsed.customHeightMm ?? null,
        contentTopFirstMm: parsed.contentTopFirstMm,
        contentTopFollowMm: parsed.contentTopFollowMm,
        bottomGapFirstMm: parsed.bottomGapFirstMm,
        bottomGapFollowMm: parsed.bottomGapFollowMm,
        marginLeftMm: parsed.marginLeftMm,
        marginRightMm: parsed.marginRightMm,
      },
      actorFrom(request),
    );
  }

  @Get('admin/document-letterheads/:kind/:slot')
  @Header('Cache-Control', 'no-cache')
  async file(@Param('kind') kind: string, @Param('slot') slot: string, @Req() request: Request) {
    requireAdministrator(request);
    const parsedKind = parseKind(kind);
    const page = parsePage(slot);
    const stored = await this.letterheads.file(parsedKind, page);
    const type = stored.kind === 'pdf' ? 'application/pdf' : 'image/svg+xml';
    return new StreamableFile(stored.bytes, {
      type,
      disposition: `inline; filename*=UTF-8''${encodeURIComponent(stored.filename)}`,
    });
  }

  @Post('admin/document-letterheads/:kind/:slot')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: multer.memoryStorage(),
      limits: { fileSize: LETTERHEAD_BYTE_LIMIT },
    }),
  )
  upload(
    @Param('kind') kind: string,
    @Param('slot') slot: string,
    @UploadedFile() file: { buffer?: Buffer } | undefined,
    @Req() request: Request,
  ) {
    requireAdministrator(request);
    const parsedKind = parseKind(kind);
    const page = parsePage(slot);
    if (!file?.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Eine Datei ist erforderlich.');
    }
    return this.letterheads.upload(parsedKind, page, file.buffer, actorFrom(request));
  }

  @Delete('admin/document-letterheads/:kind/:slot')
  remove(@Param('kind') kind: string, @Param('slot') slot: string, @Req() request: Request) {
    requireAdministrator(request);
    return this.letterheads.remove(parseKind(kind), parsePage(slot), actorFrom(request));
  }
}

function parseKind(kind: string) {
  if (!isDocumentTemplateKind(kind)) {
    throw new BadRequestException('Die Art des Briefpapiers ist ungültig.');
  }
  return kind;
}

function parsePage(slot: string): 'first' | 'follow' {
  if (slot === 'first' || slot === 'follow') return slot;
  throw new BadRequestException('Die Seite des Briefpapiers ist ungültig.');
}
