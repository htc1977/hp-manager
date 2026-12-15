import { Module } from '@nestjs/common';
import { DeletionService } from './deletion.service';
import { PrivacyController } from './privacy.controller';
import { PrivacyService } from './privacy.service';

@Module({
  controllers: [PrivacyController],
  providers: [PrivacyService, DeletionService],
})
export class PrivacyModule {}
