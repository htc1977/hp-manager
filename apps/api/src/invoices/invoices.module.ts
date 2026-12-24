import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module';
import { DownloadController } from '../download/download.controller';
import { DownloadService } from '../download/download.service';
import { SmtpMailer } from '../mail/smtp-mailer';
import { InvoiceSettingsService } from './invoice-settings.service';
import { InvoicesController } from './invoices.controller';
import { InvoicesService } from './invoices.service';

@Module({
  imports: [AdminModule],
  controllers: [InvoicesController, DownloadController],
  providers: [InvoicesService, InvoiceSettingsService, DownloadService, SmtpMailer],
})
export class InvoicesModule {}
