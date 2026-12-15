import { Module } from '@nestjs/common';
import { AnamnesisController, AnamnesisTemplateController } from './anamnesis.controller';
import { AnamnesisService } from './anamnesis.service';

@Module({
  controllers: [AnamnesisTemplateController, AnamnesisController],
  providers: [AnamnesisService],
})
export class AnamnesisModule {}
