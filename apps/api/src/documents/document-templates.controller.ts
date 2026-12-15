import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { isDocumentTemplateKind, type DocumentTemplateKind } from '@hp/shared';
import type { Request } from 'express';
import { actorFrom } from '../audit/actor';
import { parseDto } from '../http/parse-dto';
import { requireAdministrator } from '../users/access';
import {
  DocumentTemplateActiveDto,
  DocumentTemplateCreateDto,
  DocumentTemplateWriteDto,
} from './dto/document-template.dto';
import { DocumentTemplateService } from './document-template.service';

const templateId = new ParseIntPipe({
  exceptionFactory: () => new BadRequestException('Die Vorlagen-Id ist ungültig.'),
});

@Controller('admin/document-templates')
export class DocumentTemplateAdminController {
  constructor(
    @Inject(DocumentTemplateService) private readonly templates: DocumentTemplateService,
  ) {}

  @Get()
  list(@Query('kind') kind: string | undefined, @Req() request: Request) {
    requireAdministrator(request);
    return this.templates.list(parseKind(kind));
  }

  @Get(':id')
  detail(@Param('id', templateId) id: number, @Req() request: Request) {
    requireAdministrator(request);
    return this.templates.detail(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() body: unknown, @Req() request: Request) {
    requireAdministrator(request);
    return this.templates.create(
      await parseDto(DocumentTemplateCreateDto, body),
      actorFrom(request),
    );
  }

  @Patch(':id/active')
  async setActive(
    @Param('id', templateId) id: number,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    requireAdministrator(request);
    const parsed = await parseDto(DocumentTemplateActiveDto, body);
    return this.templates.setActive(id, parsed.active, actorFrom(request));
  }

  @Patch(':id')
  async update(
    @Param('id', templateId) id: number,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    requireAdministrator(request);
    return this.templates.update(
      id,
      await parseDto(DocumentTemplateWriteDto, body),
      actorFrom(request),
    );
  }
}

@Controller('document-templates')
export class DocumentTemplateOptionsController {
  constructor(
    @Inject(DocumentTemplateService) private readonly templates: DocumentTemplateService,
  ) {}

  @Get('options')
  options(@Query('kind') kind: string | undefined) {
    return this.templates.options(parseKind(kind));
  }
}

function parseKind(kind: string | undefined): DocumentTemplateKind | undefined {
  if (kind === undefined || kind.trim() === '') return undefined;
  if (!isDocumentTemplateKind(kind)) {
    throw new BadRequestException('Die Art ist ungültig.');
  }
  return kind;
}
