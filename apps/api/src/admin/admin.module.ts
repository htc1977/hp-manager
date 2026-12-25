import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { BrandingController } from './branding.controller';
import { BrandingService } from './branding.service';
import { FontsService } from './fonts.service';
import { InvoiceLayoutController } from './invoice-layout.controller';
import { InvoiceLayoutService } from './invoice-layout.service';
import { MailDebugService } from './mail-debug.service';

@Module({
  controllers: [AdminController, BrandingController, InvoiceLayoutController],
  providers: [MailDebugService, BrandingService, FontsService, InvoiceLayoutService],
  exports: [BrandingService, FontsService, InvoiceLayoutService],
})
export class AdminModule {}
