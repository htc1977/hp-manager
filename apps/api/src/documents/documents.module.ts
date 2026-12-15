import { Module } from '@nestjs/common';
import {
  DocumentTemplateAdminController,
  DocumentTemplateOptionsController,
} from './document-templates.controller';
import { DocumentTemplateService } from './document-template.service';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';

@Module({
  controllers: [
    DocumentsController,
    DocumentTemplateAdminController,
    DocumentTemplateOptionsController,
  ],
  providers: [DocumentsService, DocumentTemplateService],
  exports: [DocumentsService],
})
export class DocumentsModule {}
