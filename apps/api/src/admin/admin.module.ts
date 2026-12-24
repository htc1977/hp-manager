import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { BrandingController } from './branding.controller';
import { BrandingService } from './branding.service';
import { InvoiceLayoutController } from './invoice-layout.controller';
import { InvoiceLayoutService } from './invoice-layout.service';
import { MailDebugService } from './mail-debug.service';

@Module({
  controllers: [AdminController, BrandingController, InvoiceLayoutController],
  providers: [MailDebugService, BrandingService, InvoiceLayoutService],
  exports: [BrandingService, InvoiceLayoutService],
})
export class AdminModule {}
