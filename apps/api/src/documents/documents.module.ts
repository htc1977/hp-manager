import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module';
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
  imports: [AdminModule],
  providers: [DocumentsService, DocumentTemplateService],
  exports: [DocumentsService],
})
export class DocumentsModule {}
