import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { BrandingController } from './branding.controller';
import { BrandingService } from './branding.service';
import { MailDebugService } from './mail-debug.service';

@Module({
  controllers: [AdminController, BrandingController],
  providers: [MailDebugService, BrandingService],
  exports: [BrandingService],
})
export class AdminModule {}
