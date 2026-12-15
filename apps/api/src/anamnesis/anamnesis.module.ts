import { Module } from '@nestjs/common';
import { SmtpMailer } from '../mail/smtp-mailer';
import { PortalController } from '../portal/portal.controller';
import { AnamnesisController, AnamnesisTemplateController } from './anamnesis.controller';
import { AnamnesisService } from './anamnesis.service';

@Module({
  controllers: [AnamnesisTemplateController, AnamnesisController, PortalController],
  providers: [AnamnesisService, SmtpMailer],
})
export class AnamnesisModule {}
