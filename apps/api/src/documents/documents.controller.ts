import {
  BadRequestException,
  Body,
  Controller,
  Delete,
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
  UploadedFile,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { DOCUMENT_MAX_BYTES } from '@hp/shared';
import type { Request } from 'express';
import multer from 'multer';
import { actorFrom } from '../audit/actor';
import { parseDto } from '../http/parse-dto';
import { DocumentUploadFilter } from './document-upload.filter';
import { DocumentsService, type UploadedBytes } from './documents.service';
import { DocumentPatchDto } from './dto/document-title.dto';
import { DocumentFromTemplateDto, PrescriptionCreateDto } from './dto/document-template.dto';

const patientId = new ParseIntPipe({
  exceptionFactory: () => new BadRequestException('Die Patienten-Id ist ungültig.'),
});

const documentId = new ParseIntPipe({
  exceptionFactory: () => new BadRequestException('Die Dokument-Id ist ungültig.'),
});

@Controller()
@UseFilters(DocumentUploadFilter)
export class DocumentsController {
  constructor(@Inject(DocumentsService) private readonly documents: DocumentsService) {}

  @Get('patients/:id/documents')
  list(@Param('id', patientId) id: number) {
    return this.documents.list(id);
  }

  @Post('patients/:id/documents')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: multer.memoryStorage(),
      limits: { fileSize: DOCUMENT_MAX_BYTES },
    }),
  )
  create(
    @Param('id', patientId) id: number,
    @UploadedFile() file: UploadedBytes | undefined,
    @Body('title') title: unknown,
    @Body('released') released: unknown,
    @Req() request: Request,
  ) {
    return this.documents.create(id, title, file, actorFrom(request), released);
  }

  @Post('patients/:id/documents/from-template')
  @HttpCode(HttpStatus.CREATED)
  async fromTemplate(
    @Param('id', patientId) id: number,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    return this.documents.createFromTemplate(
      id,
      await parseDto(DocumentFromTemplateDto, body),
      actorFrom(request),
    );
  }

  @Post('patients/:id/documents/from-template/preview')
  @HttpCode(HttpStatus.OK)
  async previewFromTemplate(@Param('id', patientId) id: number, @Body() body: unknown) {
    return this.documents.previewFromTemplate(id, await parseDto(DocumentFromTemplateDto, body));
  }

  @Post('patients/:id/documents/from-template/text-preview')
  @HttpCode(HttpStatus.OK)
  async textPreview(@Param('id', patientId) id: number, @Body() body: unknown) {
    return this.documents.textPreview(id, await parseDto(DocumentFromTemplateDto, body));
  }

  @Post('patients/:id/prescriptions/preview')
  @HttpCode(HttpStatus.OK)
  async previewPrescription(@Param('id', patientId) id: number, @Body() body: unknown) {
    return this.documents.previewPrescription(id, await parseDto(PrescriptionCreateDto, body));
  }

  @Post('patients/:id/prescriptions')
  @HttpCode(HttpStatus.CREATED)
  async prescription(
    @Param('id', patientId) id: number,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    return this.documents.createPrescription(
      id,
      await parseDto(PrescriptionCreateDto, body),
      actorFrom(request),
    );
  }

  @Get('patients/:id/documents/:documentId/file')
  file(
    @Param('id', patientId) id: number,
    @Param('documentId', documentId) docId: number,
    @Query('inline') inline?: string,
  ) {
    return this.documents.file(id, docId, inline === '1');
  }

  @Patch('patients/:id/documents/:documentId')
  async patchDocument(
    @Param('id', patientId) id: number,
    @Param('documentId', documentId) docId: number,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    const parsed = await parseDto(DocumentPatchDto, body);
    if (parsed.title !== undefined) {
      await this.documents.setTitle(id, docId, parsed.title, actorFrom(request));
    }
    if (parsed.released !== undefined) {
      return this.documents.setReleased(id, docId, parsed.released, actorFrom(request));
    }
    if (parsed.title !== undefined) {
      return this.documents.setTitle(id, docId, parsed.title, actorFrom(request));
    }
    throw new BadRequestException('Die Änderung fehlt.');
  }

  @Delete('patients/:id/documents/:documentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @Param('id', patientId) id: number,
    @Param('documentId', documentId) docId: number,
    @Req() request: Request,
  ) {
    return this.documents.remove(id, docId, actorFrom(request));
  }
}
