import { Module } from '@nestjs/common';
import { SmtpMailer } from '../mail/smtp-mailer';
import { AnamnesisController, AnamnesisTemplateController } from './anamnesis.controller';
import { AnamnesisService } from './anamnesis.service';

@Module({
  controllers: [AnamnesisTemplateController, AnamnesisController],
  providers: [AnamnesisService, SmtpMailer],
  exports: [AnamnesisService],
})
export class AnamnesisModule {}
