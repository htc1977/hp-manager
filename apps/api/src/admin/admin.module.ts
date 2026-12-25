import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { BrandingController } from './branding.controller';
import { BrandingService } from './branding.service';
import { DocumentLetterheadController } from './document-letterhead.controller';
import { DocumentLetterheadService } from './document-letterhead.service';
import { FontsService } from './fonts.service';
import { InvoiceLayoutController } from './invoice-layout.controller';
import { InvoiceLayoutService } from './invoice-layout.service';
import { MailDebugService } from './mail-debug.service';

@Module({
  controllers: [
    AdminController,
    BrandingController,
    InvoiceLayoutController,
    DocumentLetterheadController,
  ],
  providers: [
    MailDebugService,
    BrandingService,
    FontsService,
    InvoiceLayoutService,
    DocumentLetterheadService,
  ],
  exports: [BrandingService, FontsService, InvoiceLayoutService, DocumentLetterheadService],
})
export class AdminModule {}
