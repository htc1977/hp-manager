import { Module } from '@nestjs/common';
import { AnamnesisModule } from '../anamnesis/anamnesis.module';
import { SmtpMailer } from '../mail/smtp-mailer';
import { PortalAccountService } from './portal-account.service';
import { PortalContentService } from './portal-content.service';
import { PortalController } from './portal.controller';
import { PortalStaffController } from './portal-staff.controller';

@Module({
  imports: [AnamnesisModule],
  controllers: [PortalController, PortalStaffController],
  providers: [PortalAccountService, PortalContentService, SmtpMailer],
})
export class PortalModule {}
